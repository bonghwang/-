import React, { useState, useEffect } from 'react';
import { Upload, Users, FileSpreadsheet, CheckCircle, Trash2, Search, AlertTriangle, UserCog } from 'lucide-react';
import { collection, doc, deleteDoc, onSnapshot, query, orderBy, writeBatch, where, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';

interface Student {
  id: string;
  name: string;
  grade: number;
  classNum: number;
}

interface Teacher {
  id: string;
  name: string;
  email: string;
  role: string;
  assignedGrade?: string;
  assignedClass?: string;
}

export default function StudentManagement() {
  const [activeTab, setActiveTab] = useState<'students' | 'teachers'>('students');
  
  // Student State
  const [bulkData, setBulkData] = useState('');
  const [message, setMessage] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  
  // Teacher State
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherSearchTerm, setTeacherSearchTerm] = useState('');
  const [teacherToDelete, setTeacherToDelete] = useState<Teacher | null>(null);
  
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    // Fetch Students
    const qStudents = query(collection(db, 'students'));
    const unsubscribeStudents = onSnapshot(qStudents, (snapshot) => {
      const studentData: Student[] = [];
      snapshot.forEach((doc) => {
        studentData.push({ id: doc.id, ...doc.data() } as Student);
      });
      studentData.sort((a, b) => a.id.localeCompare(b.id));
      setStudents(studentData);
    }, (error) => {
      console.error("Error fetching students:", error);
    });

    // Fetch All Users
    const qTeachers = query(collection(db, 'users'));
    const unsubscribeTeachers = onSnapshot(qTeachers, (snapshot) => {
      const teacherData: Teacher[] = [];
      snapshot.forEach((doc) => {
        teacherData.push({ id: doc.id, ...doc.data() } as Teacher);
      });
      // Sort by grade and class
      teacherData.sort((a, b) => {
        if (a.assignedGrade !== b.assignedGrade) {
          return (a.assignedGrade || '') > (b.assignedGrade || '') ? 1 : -1;
        }
        return (a.assignedClass || '') > (b.assignedClass || '') ? 1 : -1;
      });
      setTeachers(teacherData);
    }, (error) => {
      console.error("Error fetching teachers:", error);
    });

    return () => {
      unsubscribeStudents();
      unsubscribeTeachers();
    };
  }, []);

  const handleBulkUpload = async () => {
    if (!bulkData.trim()) return;
    setIsProcessing(true);
    
    try {
      const lines = bulkData.split(/\r?\n/).filter(l => l.trim() !== '');
      const newStudents: Student[] = lines.map(line => {
        const separator = line.includes('\t') ? '\t' : /\s+/;
        const parts = line.trim().split(separator);
        
        const id = parts[0]?.trim() || '';
        const name = parts.slice(1).join(' ').trim() || '이름없음';
        
        const grade = parseInt(id.charAt(0)) || 0;
        let classNum = parseInt(id.charAt(1)) || 0;
        if (id.length >= 5) {
          classNum = parseInt(id.substring(1, 3)) || 0;
        }

        return { id, name, grade, classNum };
      }).filter(s => s.id.length > 0 && !isNaN(Number(s.id)));
      
      if (newStudents.length === 0) {
        setMessage("유효한 학생 데이터가 없습니다. 학번이 숫자로 되어 있는지 확인해주세요.");
        setIsProcessing(false);
        return;
      }

      const chunks = [];
      for (let i = 0; i < newStudents.length; i += 500) {
        chunks.push(newStudents.slice(i, i + 500));
      }
      
      for (const chunk of chunks) {
        const batch = writeBatch(db);
        chunk.forEach(student => {
          const docRef = doc(db, 'students', student.id);
          batch.set(docRef, {
            id: student.id,
            name: student.name,
            grade: student.grade,
            classNum: student.classNum
          });
        });
        await batch.commit();
      }
      
      setMessage(`총 ${newStudents.length}명의 학생 명단이 성공적으로 추가되었습니다.`);
      setBulkData('');
      
      setTimeout(() => {
        setMessage('');
      }, 3000);
    } catch (error) {
      console.error("Error adding students: ", error);
      setMessage("학생 명단 추가 중 오류가 발생했습니다. 콘솔을 확인해주세요.");
    } finally {
      setIsProcessing(false);
    }
  };

  const confirmDeleteStudent = async () => {
    if (studentToDelete) {
      setIsProcessing(true);
      try {
        await deleteDoc(doc(db, 'students', studentToDelete.id));
        setStudentToDelete(null);
      } catch (error) {
        console.error("Error deleting student: ", error);
        alert("삭제 중 오류가 발생했습니다.");
      } finally {
        setIsProcessing(false);
      }
    }
  };

  const confirmDeleteTeacher = async () => {
    if (teacherToDelete) {
      setIsProcessing(true);
      try {
        // Delete the user account from Firestore completely
        await deleteDoc(doc(db, 'users', teacherToDelete.id));
        setTeacherToDelete(null);
      } catch (error) {
        console.error("Error deleting teacher: ", error);
        alert("삭제 중 오류가 발생했습니다.");
      } finally {
        setIsProcessing(false);
      }
    }
  };

  const filteredStudents = students.filter(s => 
    s.name.includes(searchTerm) || s.id.includes(searchTerm)
  );

  const filteredTeachers = teachers.filter(t => 
    t.name.includes(teacherSearchTerm) || 
    (t.assignedGrade && t.assignedGrade.includes(teacherSearchTerm)) ||
    (t.assignedClass && t.assignedClass.includes(teacherSearchTerm))
  );

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">명단 관리</h2>

      {/* Tabs */}
      <div className="flex gap-2 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
        <button 
          onClick={() => setActiveTab('students')} 
          className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2 ${activeTab === 'students' ? 'bg-white dark:bg-gray-700 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >
          <Users size={18} />
          학생 관리
        </button>
        <button 
          onClick={() => setActiveTab('teachers')} 
          className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2 ${activeTab === 'teachers' ? 'bg-white dark:bg-gray-700 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >
          <UserCog size={18} />
          계정 관리
        </button>
      </div>

      {activeTab === 'students' ? (
        <>
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700 animate-in fade-in">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center">
                <FileSpreadsheet size={20} />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">학생 명단 일괄 입력</h3>
                <p className="text-xs text-gray-500">엑셀에서 학번과 이름을 복사하여 붙여넣으세요.</p>
              </div>
            </div>

            {message && (
              <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl flex items-center gap-2 text-green-700 dark:text-green-400 text-sm font-medium">
                <CheckCircle size={16} />
                {message}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  데이터 입력 (학번 이름)
                </label>
                <textarea
                  value={bulkData}
                  onChange={(e) => setBulkData(e.target.value)}
                  placeholder="예시:&#10;2301 김학생&#10;2302 이학생&#10;2303 박학생"
                  className="w-full h-48 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 outline-none focus:ring-2 focus:ring-blue-500 resize-none font-mono text-sm"
                />
              </div>

              <button
                onClick={handleBulkUpload}
                disabled={!bulkData.trim() || isProcessing}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Upload size={18} />
                {isProcessing ? '처리 중...' : '명단 일괄 추가하기'}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700 animate-in fade-in">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">전체 학생 명단</h3>
                  <p className="text-xs text-gray-500">현재 총 {students.length}명의 학생이 등록되어 있습니다.</p>
                </div>
              </div>
            </div>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input 
                type="text" 
                placeholder="학번 또는 이름으로 검색" 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              />
            </div>

            <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {filteredStudents.length > 0 ? (
                filteredStudents.map(student => (
                  <div key={student.id} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-700 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold text-sm">
                        {student.id.slice(-2)}
                      </div>
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">{student.name}</p>
                        <p className="text-xs text-gray-500">{student.grade}학년 {student.classNum}반 • 학번: {student.id}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => setStudentToDelete(student)}
                      className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                      title="퇴소자 삭제"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                  검색 결과가 없습니다.
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-700 animate-in fade-in">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center">
                <UserCog size={20} />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">등록된 계정 명단</h3>
                <p className="text-xs text-gray-500">현재 총 {teachers.length}개의 계정이 등록되어 있습니다.</p>
              </div>
            </div>
          </div>

          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="text" 
              placeholder="이름 또는 학년/반으로 검색" 
              value={teacherSearchTerm}
              onChange={(e) => setTeacherSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-sm"
            />
          </div>

          <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
            {filteredTeachers.length > 0 ? (
              filteredTeachers.map(teacher => (
                <div key={teacher.id} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-700 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                      {teacher.name.charAt(0)}
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 dark:text-white">{teacher.name}</p>
                      <p className="text-xs text-gray-500">{teacher.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="px-2 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-md">
                      {teacher.role === 'admin' ? '관리자' : 
                       teacher.role === 'teacher' ? '교사' : 
                       teacher.role === 'homeroom' ? '담임교사' : 
                       teacher.role === 'grade_head' ? '학년부장' : 
                       teacher.role === 'student' ? '학생' : 
                       teacher.role === 'parent' ? '학부모' : '일반'}
                    </span>
                    {teacher.role === 'grade_head' && teacher.assignedGrade ? (
                      <span className="px-3 py-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-sm font-medium rounded-full whitespace-nowrap">
                        {teacher.assignedGrade}학년 부장
                      </span>
                    ) : teacher.assignedGrade && teacher.assignedClass ? (
                      <span className="px-3 py-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-sm font-medium rounded-full whitespace-nowrap">
                        {teacher.assignedGrade}학년 {teacher.assignedClass}반
                      </span>
                    ) : (
                      <span className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-sm font-medium rounded-full whitespace-nowrap">
                        미배정
                      </span>
                    )}
                    <button
                      onClick={() => setTeacherToDelete(teacher)}
                      className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                      title="계정 삭제"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                검색 결과가 없습니다.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Student Modal */}
      {studentToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4 text-red-600 dark:text-red-400">
              <AlertTriangle size={24} />
              <h3 className="text-lg font-bold">퇴소자 삭제 확인</h3>
            </div>
            <p className="text-gray-700 dark:text-gray-300 mb-6">
              <span className="font-bold">{studentToDelete.id} {studentToDelete.name}</span> 학생을 명단에서 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setStudentToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl font-medium transition-colors"
              >
                취소
              </button>
              <button
                onClick={confirmDeleteStudent}
                disabled={isProcessing}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-xl font-medium transition-colors shadow-sm"
              >
                {isProcessing ? '삭제 중...' : '삭제하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Teacher Modal */}
      {teacherToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4 text-red-600 dark:text-red-400">
              <AlertTriangle size={24} />
              <h3 className="text-lg font-bold">계정 삭제 확인</h3>
            </div>
            <p className="text-gray-700 dark:text-gray-300 mb-6">
              <span className="font-bold">{teacherToDelete.name}</span> 계정을 완전히 삭제하시겠습니까? <br/><br/>
              <span className="text-sm text-gray-500">이 작업은 되돌릴 수 없으며, 해당 사용자의 모든 권한이 삭제됩니다.</span>
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setTeacherToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl font-medium transition-colors"
              >
                취소
              </button>
              <button
                onClick={confirmDeleteTeacher}
                disabled={isProcessing}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-xl font-medium transition-colors shadow-sm"
              >
                {isProcessing ? '삭제 중...' : '계정 삭제'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
