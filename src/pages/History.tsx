import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Calendar, Search, User, Users, Settings, AlertCircle, Download, Printer } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase';

export default function History() {
  const { user, profile, updateProfile } = useAuth();
  
  // State for teacher/homeroom search
  const [grade, setGrade] = useState('');
  const [classNum, setClassNum] = useState('');
  const [searchType, setSearchType] = useState<'daily' | 'range'>('daily');
  
  const today = new Date().toISOString().split('T')[0];
  const [date, setDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  
  const [classResult, setClassResult] = useState<any[] | null>(null);
  
  // Settings for homeroom teachers
  const [isSettingClass, setIsSettingClass] = useState(false);
  const [settingGrade, setSettingGrade] = useState('');
  const [settingClassNum, setSettingClassNum] = useState('');
  const [settingError, setSettingError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isHomeroom = profile?.role === 'homeroom';
  const isGradeHead = profile?.role === 'grade_head';
  const isAdminOrTeacher = profile?.role === 'admin' || profile?.role === 'teacher';
  const hasAssignedGrade = profile?.assignedGrade;
  const hasAssignedClass = profile?.assignedGrade && profile?.assignedClass;

  useEffect(() => {
    if (isHomeroom && hasAssignedClass) {
      setGrade(profile.assignedGrade!);
      setClassNum(profile.assignedClass!);
    } else if (isGradeHead && hasAssignedGrade) {
      setGrade(profile.assignedGrade!);
      setClassNum('all');
    }
  }, [isHomeroom, isGradeHead, hasAssignedGrade, hasAssignedClass, profile]);

  const handleSaveClass = async () => {
    if (!settingGrade || (isHomeroom && !settingClassNum)) return;
    
    setSettingError(null);
    setIsSaving(true);
    
    try {
      if (isHomeroom) {
        // Check if another user already has this class assigned
        const usersRef = collection(db, 'users');
        const q = query(
          usersRef, 
          where('role', '==', 'homeroom'),
          where('assignedGrade', '==', settingGrade),
          where('assignedClass', '==', settingClassNum)
        );
        
        const querySnapshot = await getDocs(q);
        
        const isAnotherUser = querySnapshot.docs.some(doc => doc.id !== user?.uid);
        
        if (isAnotherUser) {
          // Someone already has this class
          setSettingError(`${settingGrade}학년 ${settingClassNum}반은 이미 다른 담임교사가 등록되어 있습니다.`);
          setIsSaving(false);
          return;
        }
      }

      await updateProfile({
        assignedGrade: settingGrade,
        assignedClass: isHomeroom ? settingClassNum : null
      });
      setIsSettingClass(false);
    } catch (error) {
      console.error("Error saving class:", error);
      setSettingError("설정 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClassSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grade) return;
    if (!isAdminOrTeacher && !isGradeHead && !classNum) return;
    if (isHomeroom && !classNum) return;

    // Role-based validation
    if (isHomeroom && (grade !== profile?.assignedGrade || classNum !== profile?.assignedClass)) {
      alert("담임교사는 본인의 담당 학급만 조회할 수 있습니다.");
      return;
    }
    if (isGradeHead && grade !== profile?.assignedGrade) {
      alert("학년부장은 본인의 담당 학년만 조회할 수 있습니다.");
      return;
    }
    
    try {
      // 1. Fetch students for the given grade and class
      const studentsRef = collection(db, 'students');
      let qStudents;
      if (classNum && classNum !== 'all') {
        qStudents = query(
          studentsRef,
          where('grade', '==', parseInt(grade)),
          where('classNum', '==', parseInt(classNum))
        );
      } else {
        qStudents = query(
          studentsRef,
          where('grade', '==', parseInt(grade))
        );
      }
      const studentSnap = await getDocs(qStudents);
      const students = studentSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as { id: string, name: string }));
      
      // Sort students by ID
      students.sort((a, b) => a.id.localeCompare(b.id));

      if (students.length === 0) {
        setClassResult([]);
        return;
      }

      const studentIds = students.map(s => s.id);
      const recordsRef = collection(db, 'attendanceRecords');
      
      let records: any[] = [];
      
      // Firestore 'in' query supports max 30 items
      const chunkSize = 30;
      for (let i = 0; i < studentIds.length; i += chunkSize) {
        const chunk = studentIds.slice(i, i + chunkSize);
        let qRecords;
        
        if (searchType === 'daily') {
          qRecords = query(
            recordsRef,
            where('date', '==', date),
            where('studentId', 'in', chunk)
          );
        } else {
          qRecords = query(
            recordsRef,
            where('studentId', 'in', chunk)
          );
        }
        
        const recordsSnap = await getDocs(qRecords);
        let chunkRecords = recordsSnap.docs.map(doc => doc.data() as any);
        
        if (searchType === 'range') {
          chunkRecords = chunkRecords.filter(r => r.date >= startDate && r.date <= endDate);
        }
        
        records = [...records, ...chunkRecords];
      }

      const statusToKorean = (status: string) => {
        switch (status) {
          case 'present': return '출석';
          case 'absent': return '결석';
          case 'early_leave': return '조퇴';
          default: return '-';
        }
      };

      const getDatesInRange = (start: string, end: string) => {
        const dates = [];
        let curr = new Date(start);
        const last = new Date(end);
        let count = 0;
        while (curr <= last && count < 31) {
          dates.push(curr.toISOString().split('T')[0]);
          curr.setDate(curr.getDate() + 1);
          count++;
        }
        return dates;
      };

      const result = students.map(student => {
        const studentRecords = records.filter(r => r.studentId === student.id);
        
        if (searchType === 'daily') {
          const record = studentRecords[0];
          const periods = ['-', '-', '-', '-', '-'];
          let note = '';
          let presentCount = 0;
          let totalPeriods = 0;
          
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
          
          const rate = totalPeriods > 0 ? `${Math.round((presentCount / totalPeriods) * 100)}%` : '-';
          
          return {
            id: student.id,
            name: student.name,
            periods,
            rate,
            note: note.trim()
          };
        } else {
          // Range search
          let presentCount = 0;
          let totalPeriods = 0;
          
          const dates = getDatesInRange(startDate, endDate);
          const formattedRecords = dates.map(d => {
            const record = studentRecords.find(r => r.date === d);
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
          
          const rate = totalPeriods > 0 ? `${Math.round((presentCount / totalPeriods) * 100)}%` : '-';
          
          return {
            id: student.id,
            name: student.name,
            rate,
            records: formattedRecords
          };
        }
      });
      
      setClassResult(result);
    } catch (error) {
      console.error("Error fetching history:", error);
      alert("출결 기록을 불러오는 중 오류가 발생했습니다.");
    }
  };

  const exportToCSV = () => {
    if (!classResult) return;
    
    const bom = '\uFEFF';
    let csvContent = '';
    
    if (searchType === 'daily') {
      csvContent = ['학번', '이름', '1교시', '2교시', '3교시', '4교시', '5교시', '출석률', '비고'].join(',') + '\n';
      classResult.forEach(student => {
        const row = [
          student.id,
          student.name,
          ...student.periods,
          student.rate,
          student.note || ''
        ];
        csvContent += row.join(',') + '\n';
      });
    } else {
      csvContent = ['학번', '이름', '기간 출석률', '날짜', '1교시', '2교시', '3교시', '4교시', '5교시', '비고'].join(',') + '\n';
      classResult.forEach(student => {
        if (student.records && student.records.length > 0) {
          student.records.forEach((record: any, idx: number) => {
            const row = [
              idx === 0 ? student.id : '',
              idx === 0 ? student.name : '',
              idx === 0 ? student.rate : '',
              record.date,
              ...record.periods,
              record.note || ''
            ];
            csvContent += row.join(',') + '\n';
          });
        } else {
          const row = [
            student.id,
            student.name,
            student.rate,
            '', '', '', '', '', '', ''
          ];
          csvContent += row.join(',') + '\n';
        }
      });
    }

    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    const filename = searchType === 'daily' 
      ? `${grade}학년${classNum && classNum !== 'all' ? classNum + '반' : '전체'}_출결현황_${date}.csv`
      : `${grade}학년${classNum && classNum !== 'all' ? classNum + '반' : '전체'}_출결현황_${startDate}_${endDate}.csv`;
      
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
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

  if (!isHomeroom && !isGradeHead && !isAdminOrTeacher) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">출결 조회</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">접근 권한 없음</h3>
          <p className="text-gray-500 dark:text-gray-400">
            출결 조회 권한이 없습니다. 관리자에게 문의하세요.
          </p>
        </div>
      </div>
    );
  }

  if ((isHomeroom || isGradeHead) && !hasAssignedGrade && !isSettingClass) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">반별 출결 조회</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 text-center">
          <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center mx-auto mb-4">
            <Settings size={32} />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">담당 정보 설정 필요</h3>
          <p className="text-gray-500 dark:text-gray-400 mb-6">
            {isHomeroom ? '담임교사는 본인의 담당 학급만 조회할 수 있습니다.' : '학년부장은 본인의 담당 학년만 조회할 수 있습니다.'}<br/>먼저 담당 정보를 설정해 주세요.
          </p>
          <button
            onClick={() => setIsSettingClass(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-xl shadow-sm transition-colors"
          >
            담당 정보 설정하기
          </button>
        </div>
      </div>
    );
  }

  if (isSettingClass) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">담당 정보 설정</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">학년</label>
              <input 
                type="number" 
                placeholder="예: 2" 
                value={settingGrade}
                onChange={(e) => setSettingGrade(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {isHomeroom && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">반</label>
                <input 
                  type="number" 
                  placeholder="예: 3" 
                  value={settingClassNum}
                  onChange={(e) => setSettingClassNum(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>
          
          {settingError && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-xl flex items-start gap-2 text-left">
              <AlertCircle className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" size={16} />
              <p className="text-sm text-red-800 dark:text-red-300">{settingError}</p>
            </div>
          )}

          <button 
            onClick={handleSaveClass}
            disabled={!settingGrade || !settingClassNum || isSaving}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl shadow-sm transition-colors mt-4"
          >
            {isSaving ? '저장 중...' : '저장하기'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">반별 출결 조회</h2>
      
      <form onSubmit={handleClassSearch} className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700 space-y-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
            <Users size={18} />
            <h3 className="font-bold">학급 검색</h3>
          </div>
          {isHomeroom ? (
            <span className="text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 px-2 py-1 rounded-md">
              내 담당 학급
            </span>
          ) : isGradeHead ? (
            <span className="text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400 px-2 py-1 rounded-md">
              내 담당 학년 ({profile?.assignedGrade}학년)
            </span>
          ) : null}
        </div>

        <div className="flex gap-2 bg-gray-100 dark:bg-gray-900 p-1 rounded-xl mb-2">
          <button 
            type="button" 
            onClick={() => setSearchType('daily')} 
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${searchType === 'daily' ? 'bg-white dark:bg-gray-800 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
          >
            날짜별
          </button>
          <button 
            type="button" 
            onClick={() => setSearchType('range')} 
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${searchType === 'range' ? 'bg-white dark:bg-gray-800 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}
          >
            기간별
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="relative">
            <input 
              type="number" 
              placeholder="학년" 
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              disabled={isHomeroom || isGradeHead}
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 pr-10 disabled:opacity-70 disabled:cursor-not-allowed"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">학년</span>
          </div>
          <div className="relative">
            <select 
              value={classNum}
              onChange={(e) => setClassNum(e.target.value)}
              disabled={isHomeroom}
              className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 pr-10 disabled:opacity-70 disabled:cursor-not-allowed appearance-none"
            >
              <option value="">반 선택</option>
              {!isHomeroom && <option value="all">전체 반</option>}
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(c => (
                <option key={c} value={c.toString()}>{c}반</option>
              ))}
            </select>
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none">반</span>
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
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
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
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">종료일</label>
              <input 
                type="date" 
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        )}

        <button 
          type="submit"
          disabled={!grade || !classNum}
          className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors mt-2"
        >
          <Search size={18} />
          조회하기
        </button>
      </form>

      {classResult && (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 print-section">
          <div className="flex justify-between items-end no-print">
            <h3 className="font-bold text-gray-900 dark:text-white">
              {grade}학년 {classNum && classNum !== 'all' ? `${classNum}반` : '전체'} 검색 결과
            </h3>
            <div className="flex gap-2">
              <button
                onClick={exportToCSV}
                className="flex items-center gap-1 text-xs font-medium bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 px-3 py-1.5 rounded-lg transition-colors"
              >
                <Download size={14} />
                엑셀 저장
              </button>
              <button
                onClick={handlePrint}
                className="flex items-center gap-1 text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 px-3 py-1.5 rounded-lg transition-colors"
              >
                <Printer size={14} />
                PDF/인쇄
              </button>
            </div>
          </div>
          
          <div className="hidden print:block mb-4">
            <h2 className="text-2xl font-bold text-center">
              {grade}학년 {classNum && classNum !== 'all' ? `${classNum}반` : '전체'} 출결 현황
            </h2>
            <p className="text-center text-gray-600 mt-1">
              {searchType === 'daily' ? `조회 일자: ${date}` : `조회 기간: ${startDate} ~ ${endDate}`}
            </p>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden print:border-none print:shadow-none">
            <div className="p-3 bg-gray-50 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700 text-sm font-medium text-gray-500 text-center">
              {searchType === 'daily' ? `${date} 출결 현황` : `${startDate} ~ ${endDate} 출석률`}
            </div>
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {classResult.map((student, idx) => (
                <li key={idx} className="p-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-600 dark:text-gray-300 font-bold text-sm">
                        {student.id.slice(-2)}
                      </div>
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">{student.name}</p>
                        <p className="text-xs text-gray-500">학번: {student.id}</p>
                      </div>
                    </div>
                    
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs text-gray-500">
                        {searchType === 'daily' ? '당일 출석률:' : '기간 출석률:'} {student.rate}
                      </span>
                    </div>
                  </div>
                  
                  {searchType === 'daily' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-5 gap-2">
                        {student.periods.map((status: string, pIdx: number) => (
                          <div key={pIdx} className="flex flex-col items-center">
                            <span className="text-[10px] text-gray-500 mb-1">{pIdx + 1}교시</span>
                            <span className={`text-xs font-medium px-2 py-1 rounded-md w-full text-center ${getStatusColor(status)}`}>
                              {status}
                            </span>
                          </div>
                        ))}
                      </div>
                      {student.note && (
                        <div className="text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-900 p-2.5 rounded-xl border border-gray-100 dark:border-gray-700">
                          <span className="font-bold mr-2 text-gray-700 dark:text-gray-300">비고:</span>
                          {student.note}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 mt-4 border-t border-gray-100 dark:border-gray-700 pt-3">
                      {student.records?.map((record: any, rIdx: number) => (
                        <div key={rIdx} className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                          <p className="text-xs font-bold text-gray-900 dark:text-white mb-2">{record.date}</p>
                          <div className="grid grid-cols-5 gap-1.5 mb-2">
                            {record.periods.map((status: string, pIdx: number) => (
                              <div key={pIdx} className="flex flex-col items-center">
                                <span className="text-[9px] text-gray-500 mb-0.5">{pIdx + 1}교시</span>
                                <span className={`text-[10px] font-medium px-1 py-0.5 rounded w-full text-center ${getStatusColor(status)}`}>
                                  {status}
                                </span>
                              </div>
                            ))}
                          </div>
                          {record.note && (
                            <div className="text-[11px] text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-900 p-1.5 rounded border border-gray-200 dark:border-gray-700">
                              <span className="font-bold mr-1 text-gray-700 dark:text-gray-300">비고:</span>
                              {record.note}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
