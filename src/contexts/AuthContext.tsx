import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';

export interface UserProfile {
  role: 'admin' | 'teacher' | 'homeroom' | 'grade_head' | 'student' | 'parent' | 'user';
  name: string;
  email: string;
  schoolId?: string;
  assignedGrade?: string | null;
  assignedClass?: string | null;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  loginWithGoogle: () => Promise<import('firebase/auth').UserCredential>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const docRef = doc(db, 'users', firebaseUser.uid);
        try {
          const docSnap = await getDoc(docRef);
          
          if (docSnap.exists()) {
            const data = docSnap.data() as UserProfile;
            const isAdminEmail = firebaseUser.email === 'bphs.dorm@gmail.com' || firebaseUser.email === 'bphs.dorm@google.com';
            
            if (isAdminEmail && data.role !== 'admin') {
              // Force update to admin if they have the admin email but wrong role
              const updatedProfile = { ...data, role: 'admin' as const };
              await updateDoc(docRef, { role: 'admin' });
              setProfile(updatedProfile);
            } else {
              setProfile(data);
            }
          } else {
            const isAdmin = firebaseUser.email === 'bphs.dorm@gmail.com' || firebaseUser.email === 'bphs.dorm@google.com';
            const newProfile: UserProfile = {
              role: isAdmin ? 'admin' : 'user',
              name: firebaseUser.displayName || 'Unknown',
              email: firebaseUser.email || '',
              schoolId: 'default-school'
            };
            
            // Use setDoc to create the profile
            await setDoc(docRef, newProfile);
            setProfile(newProfile);
          }
        } catch (error) {
          const errInfo = {
            error: error instanceof Error ? error.message : String(error),
            authInfo: {
              userId: firebaseUser.uid,
              email: firebaseUser.email,
              emailVerified: firebaseUser.emailVerified,
            },
            path: `users/${firebaseUser.uid}`
          };
          console.error("Error fetching user profile:", JSON.stringify(errInfo, null, 2));
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const loginWithGoogle = async () => {
    try {
      return await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login error:", error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const updateProfile = async (data: Partial<UserProfile>) => {
    if (!user || !profile) return;
    try {
      const docRef = doc(db, 'users', user.uid);
      await setDoc(docRef, { ...profile, ...data }, { merge: true });
      setProfile({ ...profile, ...data });
    } catch (error) {
      console.error("Error updating profile:", error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, loginWithGoogle, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
