import React, { useState, FormEvent, forwardRef, useEffect, useRef } from 'react';
import { motion, AnimatePresence, Variants } from 'framer-motion';
import { UserAvatar } from './FuadBot';
import { useAuth, UserProfile } from './AuthProvider';

interface SignUpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const allServices = [
  'Photo Manipulation', 'High-CTR Thumbnails', 'Logo Design', 'Brand Identity', 
  'Social Media Posts', 'Posters & Flyers', 'Web Banners & Ads',
  'VFX & Motion Graphics', 'YouTube Video Editing', 'Promotional Video Ads'
];

const freelancerSkills = [
  'Graphic Designer', 'Video Editor', 'Web Developer', 'UI/UX Designer',
  'Social Media Manager', 'Content Writer', 'Motion Graphics Artist', 'Illustrator'
];

const socialFields = [
    { key: 'facebook', label: 'Facebook', icon: 'fa-brands fa-facebook', placeholder: 'https://facebook.com/username' },
    { key: 'instagram', label: 'Instagram', icon: 'fa-brands fa-instagram', placeholder: 'https://instagram.com/username' },
    { key: 'youtube', label: 'YouTube', icon: 'fa-brands fa-youtube', placeholder: 'https://youtube.com/c/channel' },
    { key: 'tiktok', label: 'TikTok', icon: 'fa-brands fa-tiktok', placeholder: 'https://tiktok.com/@username' },
];

const countries = [
    "Afghanistan", "Albania", "Algeria", "Argentina", "Australia", "Austria", "Bangladesh", "Belgium", "Brazil", "Canada", "Chile", "China", "Colombia", "Denmark", "Egypt", "Finland", "France", "Germany", "Greece", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Japan", "Malaysia", "Mexico", "Morocco", "Myanmar", "Nepal", "Netherlands", "New Zealand", "Nigeria", "Norway", "Pakistan", "Philippines", "Poland", "Portugal", "Qatar", "Russia", "Saudi Arabia", "Singapore", "South Africa", "South Korea", "Spain", "Sri Lanka", "Sweden", "Switzerland", "Thailand", "Turkey", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Vietnam"
];


const SignUpModal = forwardRef<HTMLDivElement, SignUpModalProps>(({ isOpen, onClose }, ref) => {
  const [view, setView] = useState<'signup' | 'login'>('signup');
  
  // Sign Up State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pfp, setPfp] = useState<string | undefined>(undefined);
  const [role, setRole] = useState<'freelancer' | 'client' | null>(null);
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [socials, setSocials] = useState({ facebook: '', instagram: '', youtube: '', tiktok: '' });
  const pfpInputRef = useRef<HTMLInputElement>(null);
  
  // Login State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  
  // Common State
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [suggestedNames, setSuggestedNames] = useState<string[]>([]);
  
  const { loginAsGuest, login, signup } = useAuth();
  const [isGuestLocked, setIsGuestLocked] = useState(false);
  const [lockoutMessage, setLockoutMessage] = useState<string | null>(null);
  const lockoutIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const bioWordCount = bio.trim().split(/\s+/).filter(Boolean).length;
  const MAX_WORDS = 250;

  // Clear form on close/open
  useEffect(() => {
    if (isOpen) {
        setName('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');
        setLoginIdentifier('');
        setLoginPassword('');
        setBio('');
        setCountry('');
        setSelectedServices([]);
        setSocials({ facebook: '', instagram: '', youtube: '', tiktok: '' });
        setError('');
        setPfp(undefined);
        setRole(null);
        setView('signup'); // Default to sign up view
        setSuggestedNames([]);
    }
  }, [isOpen]);

  // Check for guest lockout period
  useEffect(() => {
    const updateLockoutStatus = () => {
        const lockoutUntilStr = localStorage.getItem('fuadBotGuestLockoutUntil');
        if (lockoutUntilStr) {
            const lockoutUntil = parseInt(lockoutUntilStr);
            if (Date.now() < lockoutUntil) {
                setIsGuestLocked(true);
                const timeLeftMs = lockoutUntil - Date.now();
                const hours = Math.floor(timeLeftMs / (1000 * 60 * 60));
                const minutes = Math.ceil((timeLeftMs % (1000 * 60 * 60)) / (1000 * 60));
                setLockoutMessage(`Guest mode locked. Try again in ${hours}h ${minutes}m.`);
            } else {
                localStorage.removeItem('fuadBotGuestLockoutUntil');
                setIsGuestLocked(false);
                setLockoutMessage(null);
                if (lockoutIntervalRef.current) clearInterval(lockoutIntervalRef.current);
            }
        } else {
            setIsGuestLocked(false);
            setLockoutMessage(null);
        }
    };

    if (isOpen) {
        updateLockoutStatus();
        lockoutIntervalRef.current = setInterval(updateLockoutStatus, 60000); // Update every minute
    } else {
        if (lockoutIntervalRef.current) clearInterval(lockoutIntervalRef.current);
    }

    return () => {
        if (lockoutIntervalRef.current) clearInterval(lockoutIntervalRef.current);
    };
  }, [isOpen]);
  
  const handleRoleChange = (newRole: 'freelancer' | 'client') => {
    if (role !== newRole) {
        setRole(newRole);
        setSelectedServices([]); // Reset tags when role changes
    }
  };

  const handlePfpSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const base64 = e.target?.result as string;
            if (base64.length > 2 * 1024 * 1024) { // 2MB limit
                setError('Image is too large (max 2MB).');
                return;
            }
            setPfp(base64);
            setError('');
        };
        reader.readAsDataURL(file);
    } else if (file) {
        setError('Please select a valid image file.');
    }
  };

  const handleServiceToggle = (service: string) => {
    setSelectedServices(prev => 
      prev.includes(service) ? prev.filter(s => s !== service) : [...prev, service]
    );
  };
  
  const handleSocialChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setSocials(prev => ({...prev, [name]: value}));
  }

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuggestedNames([]);
    setIsLoading(true);

    try {
        if (view === 'signup') {
            const trimmedName = name.trim();
            const trimmedEmail = email.trim();

            if (!trimmedName || !trimmedEmail || !password) {
              throw new Error('Please fill in your name, email, and password.');
            }
            if (password.length < 9) {
                throw new Error('Password must be at least 9 characters long.');
            }
            if(password !== confirmPassword) {
                throw new Error("Passwords do not match.");
            }
            if (!role) {
                throw new Error('Please select your role (Freelancer or Client).');
            }
            if (bioWordCount > MAX_WORDS) {
                throw new Error(`Your bio cannot exceed ${MAX_WORDS} words.`);
            }
            if (trimmedName.toLowerCase() === 'fuad ahmed' || trimmedName.toLowerCase() === 'fuadbot') {
                throw new Error('This name is reserved. Please choose another.');
            }
            
            const userData = {
                name: trimmedName,
                email: trimmedEmail,
                password,
                pfp,
                role,
                bio: bio.trim() || undefined,
                country: country || undefined,
                selectedServices,
                socials: {
                    facebook: socials.facebook.trim() || undefined,
                    instagram: socials.instagram.trim() || undefined,
                    youtube: socials.youtube.trim() || undefined,
                    tiktok: socials.tiktok.trim() || undefined,
                }
            };
            await signup(userData as any); // Type assertion to match expected structure
        } else { // Login
            if (!loginIdentifier || !loginPassword) {
                throw new Error("Please enter your username/email and password.");
            }
            await login(loginIdentifier, loginPassword);
        }
    } catch (err: any) {
        if (err.code === 'USERNAME_TAKEN') {
            const baseName = name.trim().replace(/\s+/g, '');
            const suggestions = [
                `${baseName}${Math.floor(10 + Math.random() * 90)}`,
                `${baseName}_official`,
                `TheReal${baseName}`
            ].filter(s => s.length < 20);
            setSuggestedNames(suggestions);
            setError(err.message);
        } else {
            setError(err.message || 'An unexpected error occurred.');
        }
    } finally {
        setIsLoading(false);
    }
  };

  const backdropVariants: Variants = { hidden: { opacity: 0 }, visible: { opacity: 1 }, exit: { opacity: 0 } };
  const modalVariants: Variants = { hidden: { opacity: 0, scale: 0.8, y: 50 }, visible: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.3 } }, exit: { opacity: 0, scale: 0.8, y: 50, transition: { duration: 0.2 } }, };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4" variants={backdropVariants} initial="hidden" animate="visible" exit="exit" onClick={onClose} aria-modal="true" role="dialog" aria-labelledby="auth-modal-title">
          <motion.div ref={ref} className="relative w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl shadow-[#E34234]/20 flex flex-col" variants={modalVariants} onClick={(e) => e.stopPropagation()}>
            <div className="free-badge">Free</div>
            <motion.button type="button" onClick={onClose} className="absolute top-3 right-4 text-slate-500 hover:text-white transition-colors z-10" aria-label="Close" whileHover={{ scale: 1.2, rotate: 90 }} whileTap={{ scale: 0.9 }}> <i className="fa-solid fa-times text-xl"></i> </motion.button>
            <div className="p-6 sm:p-8 text-center">
                <h3 id="auth-modal-title" className="text-2xl font-bold text-white mb-2">
                    {view === 'signup' ? <>Welcome to <span className="text-[#E34234]">FuadBot!</span></> : <>Welcome <span className="text-[#E34234]">Back!</span></>}
                </h3>
                <p className="text-slate-400 mb-6">
                    {view === 'signup' ? 'Create your public profile to begin chatting.' : 'Log in to continue your session.'}
                </p>
            </div>
            
            <form onSubmit={handleFormSubmit} className="flex flex-col gap-4 px-6 sm:px-8 pb-4 max-h-[70vh] overflow-y-auto">
                <AnimatePresence mode="wait">
                    <motion.div 
                        key={view}
                        initial={{ opacity: 0, x: view === 'signup' ? 50 : -50 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: view === 'signup' ? -50 : 50 }}
                        transition={{ duration: 0.3, ease: 'easeInOut' }}
                    >
                        {view === 'signup' ? (
                            <div className="flex flex-col gap-4">
                               <div className="flex flex-col items-center gap-4 sm:flex-row">
                                    <div className="relative">
                                        <UserAvatar name={name || 'Guest'} pfp={pfp} size="w-20 h-20" />
                                        <button type="button" onClick={() => pfpInputRef.current?.click()} className="absolute -bottom-1 -right-1 w-8 h-8 bg-slate-600 hover:bg-[#E34234] text-white rounded-full flex items-center justify-center border-2 border-slate-900 transition-colors" aria-label="Upload profile picture">
                                            <i className="fa-solid fa-camera text-sm"></i>
                                        </button>
                                        <input type="file" ref={pfpInputRef} onChange={handlePfpSelect} accept="image/png, image/jpeg, image/webp" className="hidden" />
                                    </div>
                                    <div className="w-full space-y-3">
                                        <input type="text" value={name} onChange={e => { setName(e.target.value); setSuggestedNames([]); }} placeholder="Your Name*" required className="h-11 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                                        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Your Email*" required className="h-11 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                                    </div>
                                </div>
                                {suggestedNames.length > 0 && (
                                    <div className="text-left mt-2 p-2 bg-slate-800/50 rounded-md">
                                        <p className="text-xs text-slate-400 mb-2">Suggestions:</p>
                                        <div className="flex flex-wrap gap-2">
                                            {suggestedNames.map(suggestion => (
                                                <button
                                                    type="button"
                                                    key={suggestion}
                                                    onClick={() => {
                                                        setName(suggestion);
                                                        setSuggestedNames([]);
                                                        setError('');
                                                    }}
                                                    className="text-xs font-semibold bg-slate-700 text-slate-300 py-1 px-2 rounded-md hover:bg-[#E34234] hover:text-white transition-colors"
                                                >
                                                    {suggestion}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password* (min 9 chars)" required className="h-11 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                                    <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Confirm Password*" required className="h-11 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                                </div>

                                <div className="text-left mt-2">
                                    <p className="text-sm font-semibold text-slate-300 mb-2">You are a...*</p>
                                    <div className="flex gap-3">
                                        <button type="button" onClick={() => handleRoleChange('freelancer')} className={`w-full text-center font-bold py-2 rounded-lg border-2 transition-colors ${role === 'freelancer' ? 'bg-green-500/20 border-green-500 text-green-400' : 'border-slate-600 text-slate-300 hover:border-slate-500'}`}>
                                            <i className="fa-solid fa-briefcase mr-2"></i>Freelancer
                                        </button>
                                        <button type="button" onClick={() => handleRoleChange('client')} className={`w-full text-center font-bold py-2 rounded-lg border-2 transition-colors ${role === 'client' ? 'bg-blue-500/20 border-blue-500 text-blue-400' : 'border-slate-600 text-slate-300 hover:border-slate-500'}`}>
                                           <i className="fa-solid fa-user-tie mr-2"></i>Client
                                        </button>
                                    </div>
                                </div>
                                
                                <AnimatePresence>
                                {role && (
                                    <motion.div key="details" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.4, ease: 'easeInOut' }} className="overflow-hidden space-y-4">
                                        <div className="mt-4 text-left">
                                            <label htmlFor="bio" className="text-sm font-semibold text-slate-300 mb-2 block">About You (Optional)</label>
                                            <textarea id="bio" value={bio} onChange={e => setBio(e.target.value)} placeholder="Tell us a bit about yourself or your needs..." rows={3} className="w-full p-3 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors text-sm"></textarea>
                                            <p className={`text-xs text-right mt-1 ${bioWordCount > MAX_WORDS ? 'text-red-400' : 'text-slate-500'}`}>{bioWordCount}/{MAX_WORDS} words</p>
                                        </div>
                                         <div className="text-left">
                                            <label htmlFor="country" className="text-sm font-semibold text-slate-300 mb-2 block">Country (Optional)</label>
                                            <div className="relative">
                                               <i className="fa-solid fa-globe absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
                                                <select id="country" value={country} onChange={e => setCountry(e.target.value)} className="w-full h-11 pl-9 pr-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors appearance-none">
                                                    <option value="">Select your country</option>
                                                    {countries.map(c => <option key={c} value={c}>{c}</option>)}
                                                </select>
                                            </div>
                                        </div>
                                        <div className="text-left">
                                          <p className="text-sm font-semibold text-slate-300 mb-2">{role === 'client' ? 'Interested in... (Optional)' : 'Your Skills are... (Optional)'}</p>
                                          <div className="flex flex-wrap gap-2">
                                            {(role === 'client' ? allServices : freelancerSkills).map(tag => { const isSelected = selectedServices.includes(tag); return ( <motion.button type="button" key={tag} onClick={() => handleServiceToggle(tag)} className={`font-medium py-1.5 px-3 rounded-md text-xs transition-all duration-200 border ${ isSelected ? 'bg-[#E34234] border-[#E34234] text-white' : 'bg-transparent border-slate-600 text-slate-300 hover:border-[#E34234]/50 hover:text-white'}`} whileHover={{ y: -2 }} whileTap={{ scale: 0.95 }}>{tag}</motion.button> ); })}
                                          </div>
                                        </div>
                                        <div className="text-left">
                                            <p className="text-sm font-semibold text-slate-300 mb-2">Social Links (Optional)</p>
                                            <div className="space-y-3">
                                                {socialFields.map(field => ( <div key={field.key} className="relative"><i className={`${field.icon} absolute left-3 top-1/2 -translate-y-1/2 text-slate-400`}></i><input type="url" name={field.key} value={socials[field.key as keyof typeof socials]} onChange={handleSocialChange} placeholder={field.placeholder} className="h-11 w-full pl-9 pr-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" /></div> ))}
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                                </AnimatePresence>
                            </div>
                        ) : ( // Login View
                            <div className="flex flex-col gap-4">
                                <input type="text" value={loginIdentifier} onChange={e => setLoginIdentifier(e.target.value)} placeholder="Username or Email*" required className="h-12 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                                <input type="password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} placeholder="Password*" required className="h-12 w-full px-4 py-2 bg-slate-800 text-white rounded-md border border-slate-600 focus:border-[#E34234] focus:ring-1 focus:ring-[#E34234] focus:outline-none transition-colors" />
                            </div>
                        )}
                    </motion.div>
                </AnimatePresence>
                
              <div className="px-6 sm:px-8 pb-6 mt-4">
                <AnimatePresence> {error && !suggestedNames.length && ( <motion.p role="alert" className="text-red-400 text-sm font-semibold text-center mb-4" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>{error}</motion.p>)} </AnimatePresence>

                <motion.button type="submit" className="w-full flex items-center justify-center gap-2 font-bold py-3 px-6 rounded-lg text-base tracking-wider bg-[#E34234] text-white shadow-[0_0_15px_#E34234] hover:shadow-[0_0_25px_#E34234] transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:bg-slate-600 disabled:shadow-none" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} disabled={isLoading}>
                    {isLoading ? <><i className="fa-solid fa-spinner animate-spin"></i>Processing...</> : (view === 'signup' ? 'Create Profile & Start Chatting' : 'Login')}
                </motion.button>
                
                <p className="text-center text-sm text-slate-400 mt-4">
                    {view === 'signup' ? "Already have an account?" : "Don't have an account?"}
                    <button type="button" onClick={() => setView(v => v === 'signup' ? 'login' : 'signup')} className="font-bold text-[#E34234] hover:underline ml-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded">
                        {view === 'signup' ? "Login" : "Sign Up"}
                    </button>
                </p>

                <div className="relative my-4 flex items-center">
                    <div className="flex-grow border-t border-slate-700"></div>
                    <span className="flex-shrink mx-4 text-slate-500 text-xs">OR</span>
                    <div className="flex-grow border-t border-slate-700"></div>
                </div>

                <motion.button type="button" onClick={loginAsGuest} disabled={isGuestLocked} className="w-full flex items-center justify-center gap-2 text-center font-bold py-2 px-4 rounded-lg text-sm tracking-wider border-2 border-slate-600 text-slate-300 hover:bg-slate-800 hover:border-slate-800 transition-all duration-300 disabled:bg-slate-800 disabled:border-slate-700 disabled:cursor-not-allowed disabled:text-yellow-500/80" whileHover={!isGuestLocked ? { scale: 1.05 } : {}} whileTap={!isGuestLocked ? { scale: 0.95 } : {}}>
                    {isGuestLocked ? lockoutMessage : <><i className="fa-solid fa-user-clock text-xs"></i>Continue as Guest</>}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

export default SignUpModal;