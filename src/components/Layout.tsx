import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Home, QrCode, Users, LogOut, FileText, History, UserPlus } from 'lucide-react';

export default function Layout() {
  const { profile, logout } = useAuth();
  const location = useLocation();

  const navItems = [
    { path: '/dashboard', label: '홈', icon: Home, roles: ['admin', 'teacher', 'homeroom', 'grade_head', 'student', 'parent', 'user'] },
    { path: '/scan', label: 'QR 스캔', icon: QrCode, roles: ['teacher', 'admin', 'grade_head', 'homeroom'] },
    { path: '/attendance', label: '출결등록', icon: Users, roles: ['teacher', 'homeroom', 'admin', 'grade_head'] },
    { path: '/history', label: '출결 조회', icon: History, roles: ['student', 'parent', 'teacher', 'homeroom', 'admin', 'grade_head'] },
    { path: '/outings', label: '외출/조퇴', icon: FileText, roles: ['student', 'teacher', 'homeroom', 'admin', 'grade_head'] },
    { path: '/students', label: '명단 관리', icon: UserPlus, roles: ['admin'] },
  ];

  const filteredNav = navItems.filter(item => profile && item.roles.includes(profile.role));

  return (
    <div className="flex flex-col min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100">
      <header className="bg-blue-600 text-white shadow-md">
        <div className="max-w-md mx-auto px-4 py-3 flex justify-between items-center">
          <h1 className="text-lg font-bold">야자 출결관리</h1>
          <div className="flex items-center gap-3">
            <span className="text-sm opacity-90">{profile?.name}</span>
            <button onClick={logout} className="p-1 hover:bg-blue-700 rounded-full transition-colors">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-md w-full mx-auto p-4 pb-20 overflow-y-auto">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 w-full bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        <div className="max-w-md mx-auto flex justify-around">
          {filteredNav.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center py-3 px-2 w-full ${
                  isActive ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                <Icon size={24} className={isActive ? 'mb-1' : 'mb-1 opacity-80'} />
                <span className="text-[10px] font-medium">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
