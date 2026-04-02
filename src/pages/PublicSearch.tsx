import React, { useState } from 'react';
import { Search, LogIn, Calendar, Users, UserPlus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export default function PublicSearch() {
  const [studentId, setStudentId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [searchType, setSearchType] = useState<'daily' | 'range'>('daily');
  
  const today = new Date().toISOString().split('T')[0];
  const [date, setDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  
  const [result, setResult] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const getDatesInRange = (start: string, end: string) => {
    const dates = [];
    let curr = new Date(start);
    const last = new Date(end);
    let count = 0;
    while (curr <= last && count < 31) { // Limit to 31 days to prevent massive arrays
      dates.push(curr.toISOString().split('T')[0]);
      curr.setDate(curr.getDate() + 1);
      count++;
    }
    return dates;
  };

  const statusToKorean = (status: string) => {
    switch (status) {
      case 'present': return '출석';
      case 'absent': return '결석';
      case 'early_leave': return '조퇴';
      default: return '-';
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !studentName) return;
    
    setIsSearching(true);
    setError(null);
    setResult(null);

    try {
      // 1. Verify student
      const studentDoc = await getDoc(doc(db, 'students', studentId));
      
      if (!studentDoc.exists() || studentDoc.data().name !== studentName) {
        setError('일치하는 학생 정보가 없습니다.');
        setIsSearching(false);
        return;
      }

      // 2. Fetch attendance records
      const recordsRef = collection(db, 'attendanceRecords');
      let qRecords;
      
      if (searchType === 'daily') {
        qRecords = query(
          recordsRef,
          where('studentId', '==', studentId),
          where('date', '==', date)
        );
      } else {
        qRecords = query(
          recordsRef,
          where('studentId', '==', studentId)
        );
      }

      const recordsSnap = await getDocs(qRecords);
      let fetchedRecords = recordsSnap.docs.map(doc => doc.data() as any);
      
      if (searchType === 'range') {
        fetchedRecords = fetchedRecords.filter((r: any) => r.date >= startDate && r.date <= endDate);
      }

      let formattedRecords = [];
      let totalPeriods = 0;
      let presentCount = 0;

      if (searchType === 'daily') {
        const record = fetchedRecords[0];
        const periods = ['-', '-', '-', '-', '-'];
        let note = '';
        
        if (record && record.periods) {
          for (let i = 1; i <= 5; i++) {
            const p = record.periods[i.toString()];
            if (p) {
              periods[i-1] = statusToKorean(p.status);
              if (p.reason) note += `${i}교시: ${p.reason} `;
              totalPeriods++;
              if (p.status === 'present') presentCount++;
            }
          }
        }
        
        formattedRecords = [{
          date: date,
          periods: periods,
          note: note.trim()
        }];
      } else {
        const dates = getDatesInRange(startDate, endDate);
        formattedRecords = dates.map(d => {
          const record = fetchedRecords.find(r => r.date === d);
          const periods = ['-', '-', '-', '-', '-'];
          let note = '';
          
          if (record && record.periods) {
            for (let i = 1; i <= 5; i++) {
              const p = record.periods[i.toString()];
              if (p) {
                periods[i-1] = statusToKorean(p.status);
                if (p.reason) note += `${i}교시: ${p.reason} `;
                totalPeriods++;
                if (p.status === 'present') presentCount++;
              }
            }
          }
          
          return {
            date: d,
            periods: periods,
            note: note.trim()
          };
        });
      }

      const rate = totalPeriods > 0 ? `${Math.round((presentCount / totalPeriods) * 100)}%` : '-';

      setResult({
        name: studentName,
        id: studentId,
        rate: rate,
        records: formattedRecords
      });

    } catch (err) {
      console.error("Error searching attendance:", err);
      setError('조회 중 오류가 발생했습니다.');
    } finally {
      setIsSearching(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case '출석': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400';
      case '결석': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400';
      case '조퇴': return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400';
      case '-': return 'bg-gray-50 text-gray-400 dark:bg-gray-800/50 dark:text-gray-500';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-400';
    }
  };

  return (
    <div className="min-h-screen relative flex flex-col items-center justify-center py-12 px-4 overflow-y-auto">
      {/* Background Image */}
      <div 
        className="fixed inset-0 z-0"
        style={{
          backgroundImage: 'url("https://images.unsplash.com/photo-1541339907198-e08756ebafe3?q=80&w=2070&auto=format&fit=crop")',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {/* Dark Overlay */}
        <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-[2px]"></div>
      </div>

      <div className="relative z-10 w-full max-w-md flex flex-col items-center">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3 drop-shadow-lg tracking-tight">
            야간자율학습 출결관리
          </h1>
          <p className="text-white/80 font-medium drop-shadow-md">
            학생, 학부모 및 교직원을 위한 통합 시스템
          </p>
        </div>

        {/* Main Search Card */}
        <div className="w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl rounded-3xl p-6 md:p-8 shadow-2xl mb-6 border border-white/20">
          <div className="flex items-center gap-3 mb-6">
            <div className="bg-blue-100 dark:bg-blue-900/50 p-2.5 rounded-xl text-blue-600 dark:text-blue-400">
              <Search size={24} />
            </div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">학생/학부모 출결조회</h2>
          </div>

          <form onSubmit={handleSearch} className="space-y-5">
            <div className="flex gap-2 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
              <button 
                type="button" 
                onClick={() => setSearchType('daily')} 
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${searchType === 'daily' ? 'bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
              >
                날짜별
              </button>
              <button 
                type="button" 
                onClick={() => setSearchType('range')} 
                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${searchType === 'range' ? 'bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
              >
                기간별
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">학번 (4자리)</label>
                <input 
                  type="text" 
                  placeholder="예: 2301" 
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  maxLength={4}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">이름</label>
                <input 
                  type="text" 
                  placeholder="예: 홍길동" 
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                />
              </div>
            </div>

            {searchType === 'daily' ? (
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">조회 날짜</label>
                <div className="relative">
                  <input 
                    type="date" 
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">시작일</label>
                  <input 
                    type="date" 
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">종료일</label>
                  <input 
                    type="date" 
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 text-sm rounded-xl border border-red-100 dark:border-red-900/50">
                {error}
              </div>
            )}

            <button 
              type="submit"
              disabled={!studentId || !studentName || isSearching}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:cursor-not-allowed text-white font-bold py-3.5 px-4 rounded-xl shadow-md hover:shadow-lg flex items-center justify-center gap-2 transition-all mt-2"
            >
              <Search size={18} />
              {isSearching ? '검색 중...' : '출결 검색하기'}
            </button>
          </form>

          {result && (
            <div className="mt-8 pt-8 border-t border-gray-100 dark:border-gray-800 animate-in fade-in slide-in-from-bottom-4">
              <div className="bg-blue-50 dark:bg-blue-900/20 rounded-2xl p-5 border border-blue-100 dark:border-blue-800 text-center mb-4">
                <h3 className="text-lg font-bold text-blue-900 dark:text-blue-100 mb-1">
                  {result.id} {result.name}
                </h3>
                <p className="text-sm text-blue-600 dark:text-blue-400 font-medium">
                  {searchType === 'daily' ? `${date} 출결 현황` : `${startDate} ~ ${endDate} 출석률: ${result.rate}`}
                </p>
              </div>

              <div className="space-y-3 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
                {result.records.map((record: any, idx: number) => (
                  <div key={idx} className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-2xl border border-gray-100 dark:border-gray-700">
                    <p className="text-sm font-bold text-gray-900 dark:text-white mb-3">{record.date}</p>
                    <div className="grid grid-cols-5 gap-1.5 mb-3">
                      {record.periods.map((status: string, pIdx: number) => (
                        <div key={pIdx} className="flex flex-col items-center">
                          <span className="text-[10px] text-gray-500 mb-1">{pIdx + 1}교시</span>
                          <span className={`text-[11px] font-medium px-1.5 py-1 rounded-md w-full text-center ${getStatusColor(status)}`}>
                            {status}
                          </span>
                        </div>
                      ))}
                    </div>
                    {record.note && (
                      <div className="text-xs text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-700">
                        <span className="font-bold mr-1 text-gray-700 dark:text-gray-300">비고:</span>
                        {record.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Staff / Admin Links */}
        <div className="w-full grid grid-cols-2 gap-4">
          <Link to="/login?type=homeroom" className="bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white p-4 rounded-3xl flex flex-col items-center justify-center gap-3 transition-all group shadow-lg">
            <div className="bg-white/10 p-3 rounded-full group-hover:scale-110 group-hover:bg-white/20 transition-all">
              <UserPlus size={24} />
            </div>
            <span className="font-bold text-sm tracking-wide">담임 등록/로그인</span>
          </Link>
          
          <Link to="/login?type=admin" className="bg-black/40 hover:bg-black/50 backdrop-blur-md border border-white/10 text-white p-4 rounded-3xl flex flex-col items-center justify-center gap-3 transition-all group shadow-lg">
            <div className="bg-white/10 p-3 rounded-full group-hover:scale-110 group-hover:bg-white/20 transition-all">
              <LogIn size={24} />
            </div>
            <span className="font-bold text-sm tracking-wide">관리자 로그인</span>
          </Link>
        </div>
      </div>
    </div>
  );
}