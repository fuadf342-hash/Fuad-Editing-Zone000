import React, { createContext, useState, useContext, ReactNode, useRef, useCallback, useEffect } from 'react';
import SecretCodeModal from './SecretCodeModal';
import SignUpModal from './SignUpModal';
import { useNotifier } from './NotificationProvider';
import { motion, AnimatePresence, Variants } from 'framer-motion';

// --- Interfaces & Types ---
export interface UserProfile {
  name: string;
  email: string;
  passwordHash: string;
  pfp?: string;
  role: 'freelancer' | 'client';
  bio?: string;
  country?: string;
  rating: { score: number; count: number };
  selectedServices: string[];
  socials: {
    facebook?: string;
    instagram?: string;
    youtube?: string;
    tiktok?: string;
  };
  hasJoinedPublicChat?: boolean;
  lastUpdated: number;
  joinedDate: number;
  isGuest?: boolean;
}

interface AuthContextType {
  // Secret Mode
  isUnlocked: boolean;
  isModalOpen: boolean;
  isPrankRevealed: boolean;
  unlock: () => void;
  lock: () => void;

  // User Authentication
  currentUser: UserProfile | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  requireLogin: () => void;
  logout: () => void;
  loginAsGuest: () => void;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (userData: Omit<UserProfile, 'passwordHash' | 'rating' | 'lastUpdated' | 'joinedDate'> & { password: string }) => Promise<void>;
}

// --- Guest Notice Modal ---
const GuestNoticeModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const backdropVariants: Variants = { hidden: { opacity: 0 }, visible: { opacity: 1 } };
  const modalVariants: Variants = { hidden: { opacity: 0, scale: 0.8, y: 50 }, visible: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.3 } }, exit: { opacity: 0, scale: 0.8, y: 50 } };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="hidden"
          onClick={onClose}
        >
          <motion.div
            className="relative w-full max-w-sm bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 text-center"
            variants={modalVariants}
            onClick={(e) => e.stopPropagation()}
            role="alertdialog"
            aria-labelledby="guest-notice-title"
            aria-describedby="guest-notice-desc"
          >
            <i className="fa-solid fa-user-clock text-4xl text-[#E34234] mb-4"></i>
            <h3 id="guest-notice-title" className="text-xl font-bold text-white">Guest Mode Activated</h3>
            <p id="guest-notice-desc" className="text-slate-400 text-sm mt-2 mb-6">
              You can explore the public chat for <strong>5 minutes</strong>. To get unlimited access and use all features like DMs, please create a free account.
            </p>
            <motion.button
              onClick={onClose}
              className="w-full font-bold py-2 px-6 rounded-lg bg-[#E34234] text-white"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              I Understand
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};


// This is NOT a secure hash. For demonstration purposes only in a serverless environment.
const simpleHash = (password: string): string => {
  const salt = "fuad-bot-secure-salt-v2";
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash.toString(16) + salt;
};


// --- Helper Hook ---
function usePersistentState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
    const [value, setValue] = useState<T>(() => {
        try {
            const item = window.localStorage.getItem(key);
            return item ? JSON.parse(item) : defaultValue;
        } catch (error) {
            console.error(`Error reading localStorage key "${key}":`, error);
            return defaultValue;
        }
    });
    useEffect(() => {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            console.error(`Error setting localStorage key "${key}":`, error);
        }
    }, [key, value]);
    return [value, setValue];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const MAX_ATTEMPTS = 3;

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // --- Secret Mode State ---
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isSecretModalOpen, setIsSecretModalOpen] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [isPrankRevealed, setIsPrankRevealed] = useState(false);
  const secretModalRef = useRef<HTMLDivElement>(null);
  
  // --- User Auth State ---
  const [currentUser, setCurrentUser] = usePersistentState<UserProfile | null>('fuadBotCurrentUser_v3', null);
  const [isSignUpModalOpen, setIsSignUpModalOpen] = useState(false);
  const [isGuestNoticeOpen, setIsGuestNoticeOpen] = useState(false);
  
  const { notify } = useNotifier();

  // --- Secret Mode Logic ---
  const unlock = useCallback(() => {
    if (isUnlocked || isPrankRevealed) return;
    setAttempts(0);
    setIsSecretModalOpen(true);
  }, [isUnlocked, isPrankRevealed]);

  const lock = useCallback(() => {
    setIsUnlocked(false);
  }, []);
  
  const handleUnlockSuccess = useCallback(() => {
    setIsSecretModalOpen(false);
    setIsUnlocked(true);
    setAttempts(0);
  }, []);
  
  const handleUnlockFailure = useCallback(() => {
    const newAttempts = attempts + 1;
    setAttempts(newAttempts);
    if (newAttempts >= MAX_ATTEMPTS) {
      setIsSecretModalOpen(false);
      setIsPrankRevealed(true);
      notify("Prank Mode Activated!", { type: 'warning' });
    }
  }, [attempts, notify]);

  // --- User Auth Logic ---

  const signup = useCallback(async (userData: Omit<UserProfile, 'passwordHash' | 'rating' | 'lastUpdated' | 'joinedDate'> & { password: string }): Promise<void> => {
    const allUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]');
    const nameExists = allUsers.some(user => user.name.trim().toLowerCase() === userData.name.trim().toLowerCase());
    const emailExists = allUsers.some(user => user.email.trim().toLowerCase() === userData.email.trim().toLowerCase());

    if (nameExists) {
        const error = new Error('This username is already taken. Please choose another.');
        (error as any).code = 'USERNAME_TAKEN';
        throw error;
    }
    if (emailExists) throw new Error('This email is already registered. Please log in.');

    const passwordHash = simpleHash(userData.password);

    const newUser: UserProfile = {
        ...userData,
        passwordHash,
        rating: { score: 0, count: 0 },
        lastUpdated: Date.now(),
        joinedDate: Date.now(),
    };

    const updatedUsers = [...allUsers, newUser];
    localStorage.setItem('fuadBotAllUsers_v1', JSON.stringify(updatedUsers));
    
    setCurrentUser(newUser);
    setIsSignUpModalOpen(false);
    notify(`Welcome, ${newUser.name}! You're all set.`, { type: 'success' });
  }, [setCurrentUser, notify]);


  const login = useCallback(async (identifier: string, password: string): Promise<void> => {
    const allUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]');
    const trimmedIdentifier = identifier.trim().toLowerCase();

    const user = allUsers.find(u => u.name.toLowerCase() === trimmedIdentifier || u.email.toLowerCase() === trimmedIdentifier);

    if (!user) {
        throw new Error("No account found with that username or email.");
    }
    
    const passwordHash = simpleHash(password);
    if (user.passwordHash !== passwordHash) {
        throw new Error("Incorrect password. Please try again.");
    }

    setCurrentUser(user);
    setIsSignUpModalOpen(false);
    notify(`Welcome back, ${user.name}!`, { type: 'success' });
  }, [setCurrentUser, notify]);


  const loginAsGuest = useCallback(() => {
    const lockoutUntil = localStorage.getItem('fuadBotGuestLockoutUntil');
    if (lockoutUntil && Date.now() < parseInt(lockoutUntil)) {
        notify("Guest mode is currently locked. Please try again later.", { type: 'error' });
        return;
    }

    const guestId = Math.random().toString(36).substring(2, 8);
    const guestUser: UserProfile = {
      name: `Guest-${guestId}`,
      email: `guest-${guestId}@fuad.bot`,
      passwordHash: '', // Guests don't have passwords
      role: 'client',
      rating: { score: 0, count: 0 },
      selectedServices: [],
      socials: {},
      lastUpdated: Date.now(),
      joinedDate: Date.now(),
      isGuest: true,
    };
    setCurrentUser(guestUser);
    localStorage.setItem('fuadBotGuestSessionStart', Date.now().toString());
    setIsSignUpModalOpen(false);
    setIsGuestNoticeOpen(true);
  }, [setCurrentUser, notify]);


  const logout = useCallback(() => {
    const wasGuest = currentUser?.isGuest;
    if (wasGuest) {
      const ONE_DAY_MS = 24 * 60 * 60 * 1000;
      localStorage.setItem('fuadBotGuestLockoutUntil', (Date.now() + ONE_DAY_MS).toString());
      localStorage.removeItem('fuadBotGuestSessionStart');
      notify("Guest session ended. Please sign up to continue.", { type: 'info', duration: 6000 });
    } else if (currentUser) {
       notify("You have been logged out.", { type: "info" });
    }
    setCurrentUser(null);
    if (wasGuest) {
        setIsSignUpModalOpen(true);
    }
  }, [currentUser, setCurrentUser, notify]);


  const requireLogin = useCallback(() => {
    if (!currentUser) {
      setIsSignUpModalOpen(true);
    }
  }, [currentUser]);

  // Guest session timer effect
  useEffect(() => {
    if (!currentUser?.isGuest) {
      return;
    }

    const FIVE_MINUTES_MS = 5 * 60 * 1000;
    const sessionStartStr = localStorage.getItem('fuadBotGuestSessionStart');

    if (!sessionStartStr) {
      logout();
      return;
    }
    
    const sessionStart = parseInt(sessionStartStr);
    const timeRemaining = FIVE_MINUTES_MS - (Date.now() - sessionStart);

    const timeoutId = setTimeout(() => {
      logout();
    }, timeRemaining > 0 ? timeRemaining : 0);
    
    return () => clearTimeout(timeoutId);

  }, [currentUser, logout]);

  return (
    <AuthContext.Provider value={{ 
        isUnlocked, 
        isPrankRevealed, 
        unlock, 
        lock, 
        isModalOpen: isSecretModalOpen, 
        currentUser,
        setCurrentUser,
        requireLogin,
        logout,
        loginAsGuest,
        login,
        signup
    }}>
      {children}
      <GuestNoticeModal isOpen={isGuestNoticeOpen} onClose={() => setIsGuestNoticeOpen(false)} />
      <SecretCodeModal 
        ref={secretModalRef}
        isOpen={isSecretModalOpen}
        onClose={() => setIsSecretModalOpen(false)}
        onSuccess={handleUnlockSuccess}
        onFailure={handleUnlockFailure}
        attemptsLeft={MAX_ATTEMPTS - attempts}
      />
      <SignUpModal 
        isOpen={isSignUpModalOpen}
        onClose={() => setIsSignUpModalOpen(false)}
      />
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};