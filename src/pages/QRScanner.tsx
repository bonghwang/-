import React, { useState } from 'react';
import { Scanner } from '@yudiel/react-qr-scanner';
import { CheckCircle, XCircle } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';

const PERIODS = [1, 2, 3, 4, 5];

export default function QRScanner() {
  const { profile } = useAuth();
  const [scanResult, setScanResult] = useState<{ id: string, status: 'success' | 'error', message: string } | null>(null);
  const [currentPeriod, setCurrentPeriod] = useState(1);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleScan = async (text: string) => {
    if (!text || isProcessing) return;
    
    setIsProcessing(true);
    try {
      // 1. Check if student exists
      const studentDoc = await getDoc(doc(db, 'students', text));
      
      if (!studentDoc.exists()) {
        setScanResult({
          id: text,
          status: 'error',
          message: '등록되지 않은 학생입니다.'
        });
        setTimeout(() => setScanResult(null), 3000);
        return;
      }

      const studentData = studentDoc.data();
      const today = new Date().toISOString().split('T')[0];
      const recordId = `${text}_${today}`;
      const recordRef = doc(db, 'attendanceRecords', recordId);
      
      // 2. Fetch existing attendance record
      const recordSnap = await getDoc(recordRef);
      let existingData = recordSnap.exists() ? recordSnap.data() : { date: today, studentId: text, periods: {} };
      
      if (!existingData.periods) existingData.periods = {};
      
      // 3. Update attendance for current period
      existingData.periods[currentPeriod.toString()] = {
        status: 'present',
        reason: '',
        updatedAt: new Date().toISOString(),
        updatedBy: profile?.name || 'QR Scanner'
      };
      
      await setDoc(recordRef, existingData, { merge: true });

      setScanResult({
        id: text,
        status: 'success',
        message: `${studentData.name} 학생 ${currentPeriod}교시 출석 처리 완료`
      });
      
    } catch (error) {
      console.error("Error processing QR scan:", error);
      setScanResult({
        id: text,
        status: 'error',
        message: '출석 처리 중 오류가 발생했습니다.'
      });
    } finally {
      setTimeout(() => {
        setScanResult(null);
        setIsProcessing(false);
      }, 3000);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">QR 출석 체크</h2>
        <p className="text-gray-500 dark:text-gray-400">학생의 QR 코드를 스캔해주세요.</p>
      </div>

      <div className="flex overflow-x-auto pb-2 gap-2 snap-x hide-scrollbar justify-center">
        {PERIODS.map((p) => (
          <button
            key={p}
            onClick={() => setCurrentPeriod(p)}
            className={`snap-start whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              currentPeriod === p 
                ? 'bg-blue-600 text-white shadow-md' 
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
            }`}
          >
            {p}교시
          </button>
        ))}
      </div>

      <div className="bg-black rounded-3xl overflow-hidden shadow-xl aspect-square relative">
        <Scanner 
          onScan={(result) => handleScan(result[0].rawValue)}
          components={{
            onOff: true,
            torch: true,
            zoom: true,
            finder: true,
          }}
        />
        
        {scanResult && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm z-10">
            <div className={`p-6 rounded-2xl flex flex-col items-center text-center max-w-[80%] ${
              scanResult.status === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
            }`}>
              {scanResult.status === 'success' ? (
                <CheckCircle size={48} className="mb-3" />
              ) : (
                <XCircle size={48} className="mb-3" />
              )}
              <p className="font-bold text-lg">{scanResult.message}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
