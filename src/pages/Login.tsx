import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { BookOpen, AlertCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

export default function Login() {
  const { loginWithGoogle, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const loginType = searchParams.get('type') || 'homeroom'; // 'admin' or 'homeroom'

  const handleLogin = async () => {
    try {
      setError(null);
      setIsLoading(true);
      const credential = await loginWithGoogle();
      
      const email = credential.user.email;
      const isAdminEmail = email === 'bphs.dorm@gmail.com' || email === 'bphs.dorm@google.com';
      
      if (loginType === 'admin' && !isAdminEmail) {
        await logout();
        setError('관리자 계정(bphs.dorm@google.com)으로만 로그인할 수 있습니다.');
        return;
      }
      
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/popup-closed-by-user') {
        setError('로그인 창이 닫혔습니다. 다시 시도해 주세요. (브라우저 팝업 차단이 설정되어 있다면 해제해 주세요. 미리보기 화면에서 문제가 지속되면 우측 상단의 ↗️ 버튼을 눌러 새 탭에서 열어주세요.)');
      } else {
        setError(err.message || '로그인 중 오류가 발생했습니다.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 dark:bg-gray-900 px-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-8 text-center">
        <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <BookOpen size={32} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
          {loginType === 'admin' ? '관리자 로그인' : '교사등록/로그인'}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 mb-8">
          {loginType === 'admin' 
            ? '관리자 계정으로 로그인하여 전체 출결을 관리하세요.' 
            : '학교 계정으로 로그인하여 출결을 관리하세요.'}
        </p>
        
        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-xl flex items-start gap-3 text-left">
            <AlertCircle className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" size={18} />
            <p className="text-sm text-red-800 dark:text-red-300">{error}</p>
          </div>
        )}

        <button
          onClick={handleLogin}
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 py-3 px-4 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5" />
          {isLoading ? '로그인 중...' : 'Google 계정으로 로그인'}
        </button>
      </div>
    </div>
  );
}
