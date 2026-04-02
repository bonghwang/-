import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Clock, Check, X } from 'lucide-react';
import { collection, query, where, onSnapshot, addDoc, updateDoc, doc, orderBy } from 'firebase/firestore';
import { db } from '../firebase';

interface OutingRequest {
  id: string;
  studentId: string;
  studentName: string;
  grade: number;
  classNum: number;
  type: string;
  reason: string;
  startTime: string;
  endTime: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export default function OutingRequests() {
  const { profile, user } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [requests, setRequests] = useState<OutingRequest[]>([]);
  
  // Form state
  const [type, setType] = useState('외출');
  const [reason, setReason] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!profile) return;

    let q;
    const requestsRef = collection(db, 'outingRequests');

    if (profile.role === 'student') {
      // Students see only their own requests
      q = query(
        requestsRef, 
        where('studentId', '==', user?.uid),
        orderBy('createdAt', 'desc')
      );
    } else if (profile.role === 'homeroom' && profile.assignedGrade && profile.assignedClass) {
      // Homeroom teachers see requests for their class
      q = query(
        requestsRef,
        where('grade', '==', parseInt(profile.assignedGrade)),
        where('classNum', '==', parseInt(profile.assignedClass)),
        orderBy('createdAt', 'desc')
      );
    } else if (profile.role === 'admin' || profile.role === 'teacher' || profile.role === 'grade_head') {
      // Admins and other teachers see all requests
      q = query(requestsRef, orderBy('createdAt', 'desc'));
    } else {
      return;
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reqData: OutingRequest[] = [];
      snapshot.forEach((doc) => {
        reqData.push({ id: doc.id, ...doc.data() } as OutingRequest);
      });
      setRequests(reqData);
    });

    return () => unsubscribe();
  }, [profile, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || !startTime || !endTime || !user || !profile) return;
    
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'outingRequests'), {
        studentId: user.uid,
        studentName: profile.name,
        // Assuming student profile has grade and class, or we need to fetch it.
        // For now, we'll use 0 if not available, but in a real app, students should have this info.
        grade: profile.assignedGrade ? parseInt(profile.assignedGrade) : 0,
        classNum: profile.assignedClass ? parseInt(profile.assignedClass) : 0,
        type,
        reason,
        startTime,
        endTime,
        status: 'pending',
        createdAt: new Date().toISOString()
      });
      
      setShowForm(false);
      setReason('');
      setStartTime('');
      setEndTime('');
    } catch (error) {
      console.error("Error submitting request:", error);
      alert("신청 중 오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'outingRequests', id), {
        status: newStatus
      });
    } catch (error) {
      console.error("Error updating status:", error);
      alert("상태 업데이트 중 오류가 발생했습니다.");
    }
  };

  if (profile?.role === 'student') {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">외출/조퇴 신청</h2>
        
        {!showForm ? (
          <button 
            onClick={() => setShowForm(true)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-6 rounded-2xl shadow-sm transition-colors"
          >
            새 신청서 작성
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">구분</label>
              <select 
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="외출">외출</option>
                <option value="조퇴">조퇴</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">사유</label>
              <input 
                type="text" 
                placeholder="예: 병원 진료" 
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500" 
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">시작 시간</label>
                <input 
                  type="time" 
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500" 
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">종료 시간</label>
                <input 
                  type="time" 
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500" 
                />
              </div>
            </div>
            <div className="pt-4 flex gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="flex-1 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 py-3 rounded-xl font-medium">취소</button>
              <button type="submit" disabled={isSubmitting} className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-medium disabled:bg-blue-400">
                {isSubmitting ? '신청 중...' : '신청하기'}
              </button>
            </div>
          </form>
        )}

        <div className="mt-8">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">나의 신청 내역</h3>
          <div className="space-y-3">
            {requests.length === 0 ? (
              <div className="text-center py-8 text-gray-500 dark:text-gray-400">신청 내역이 없습니다.</div>
            ) : (
              requests.map(req => (
                <div key={req.id} className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
                  <div className="flex justify-between items-start mb-2">
                    <span className="font-bold text-gray-900 dark:text-white">[{req.type}] {req.reason}</span>
                    <span className={`text-xs font-medium px-2 py-1 rounded-md ${
                      req.status === 'pending' ? 'bg-orange-100 text-orange-800' : 
                      req.status === 'approved' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {req.status === 'pending' ? '대기중' : req.status === 'approved' ? '승인됨' : '반려됨'}
                    </span>
                  </div>
                  <div className="flex items-center text-sm text-gray-500 gap-1">
                    <Clock size={14} />
                    <span>{req.startTime} - {req.endTime}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // Teacher view
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">외출/조퇴 관리</h2>
      
      <div className="space-y-4">
        {requests.length === 0 ? (
          <div className="text-center py-8 text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
            신청 내역이 없습니다.
          </div>
        ) : (
          requests.map(req => (
            <div key={req.id} className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <p className="font-bold text-gray-900 dark:text-white text-lg">{req.studentName}</p>
                  <p className="text-xs text-gray-500">{req.grade > 0 ? `${req.grade}학년 ${req.classNum}반` : '학급 정보 없음'}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-1 rounded-md ${
                  req.status === 'pending' ? 'bg-orange-100 text-orange-800' : 
                  req.status === 'approved' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}>
                  {req.status === 'pending' ? '대기중' : req.status === 'approved' ? '승인됨' : '반려됨'}
                </span>
              </div>
              
              <div className="bg-gray-50 dark:bg-gray-900 p-3 rounded-xl mb-4">
                <p className="text-sm text-gray-700 dark:text-gray-300 mb-1"><span className="font-medium">[{req.type}] 사유:</span> {req.reason}</p>
                <div className="flex items-center text-sm text-gray-500 gap-1">
                  <Clock size={14} />
                  <span>{req.startTime} - {req.endTime}</span>
                </div>
              </div>

              {req.status === 'pending' && (
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleUpdateStatus(req.id, 'rejected')}
                    className="flex-1 flex items-center justify-center gap-1 bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 py-2 rounded-xl font-medium hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors"
                  >
                    <X size={18} /> 반려
                  </button>
                  <button 
                    onClick={() => handleUpdateStatus(req.id, 'approved')}
                    className="flex-1 flex items-center justify-center gap-1 bg-green-50 text-green-600 dark:bg-green-900/20 dark:text-green-400 py-2 rounded-xl font-medium hover:bg-green-100 dark:hover:bg-green-900/40 transition-colors"
                  >
                    <Check size={18} /> 승인
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
