import React, { useState } from 'react';
import { motion, AnimatePresence, Variants } from 'framer-motion';

// --- Action Sheet Component ---
interface AboutActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenProfileModal: () => void;
}

const AboutActionSheet: React.FC<AboutActionSheetProps> = ({ isOpen, onClose, onOpenProfileModal }) => {
  const backdropVariants: Variants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
    exit: { opacity: 0 }
  };

  const sheetVariants: Variants = {
    hidden: { y: '100%' },
    visible: { y: 0, transition: { type: 'spring', stiffness: 400, damping: 40 } },
    exit: { y: '100%', transition: { duration: 0.2 } }
  };

  const handleProfileClick = () => {
    onOpenProfileModal();
  };

  const googleLink = 'https://www.google.com/search?q=fuadeditingzone';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm md:hidden"
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
          aria-modal="true"
          role="dialog"
        >
          <motion.div
            className="w-full bg-slate-900 rounded-t-2xl border-t border-slate-700 p-4"
            variants={sheetVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-4"></div>
            <ul className="space-y-3">
              <li>
                <motion.button
                  onClick={handleProfileClick}
                  className="w-full text-left p-3 bg-slate-800 hover:bg-slate-700 rounded-lg text-white font-semibold transition-colors flex items-center gap-4"
                  whileTap={{ scale: 0.98 }}
                >
                  <i className="fa-solid fa-user-circle text-xl text-[#E34234]"></i>
                  <span>About Me</span>
                </motion.button>
              </li>
              <li>
                <motion.a
                  href={googleLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="w-full text-left p-3 bg-slate-800 hover:bg-slate-700 rounded-lg text-white font-semibold transition-colors flex items-center gap-4"
                >
                  <i className="fa-brands fa-google text-xl text-blue-400"></i>
                  <span>View Full Results on Google</span>
                </motion.a>
              </li>
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};


// --- Main MobileNav Component ---
interface MobileNavProps {
  onOpenContactModal: () => void;
  onTriggerHeroAnimation: () => void;
  onSetShowcaseTab: (tab: string) => void;
  onOpenProfileModal: () => void;
}

const MobileNav: React.FC<MobileNavProps> = ({ 
    onOpenContactModal, 
    onTriggerHeroAnimation,
    onSetShowcaseTab,
    onOpenProfileModal
}) => {
  const [isAboutSheetOpen, setIsAboutSheetOpen] = useState(false);

  const navItems = [
    { name: 'Home', icon: 'fa-solid fa-house', action: 'home' },
    { name: 'Graphic', icon: 'fa-solid fa-palette', action: 'graphic' },
    { name: 'Video', icon: 'fa-solid fa-film', action: 'video' },
    { name: 'Contact', icon: 'fa-solid fa-paper-plane', action: 'contact' },
    { name: 'About', icon: 'fa-solid fa-user-circle', action: 'about' },
  ];

  const handleNavClick = (action: string) => {
    setTimeout(() => {
        switch (action) {
            case 'home':
                onTriggerHeroAnimation();
                document.querySelector('#hero')?.scrollIntoView({ behavior: 'smooth' });
                break;
            case 'graphic':
                onSetShowcaseTab('Graphic Design');
                document.querySelector('#showcase')?.scrollIntoView({ behavior: 'smooth' });
                break;
            case 'video':
                onSetShowcaseTab('Video Editing');
                document.querySelector('#showcase')?.scrollIntoView({ behavior: 'smooth' });
                break;
            case 'contact':
                onOpenContactModal();
                break;
            case 'about':
                setIsAboutSheetOpen(true);
                break;
        }
    }, 150);
  };
  
  const handleOpenProfileFromSheet = () => {
    setIsAboutSheetOpen(false);
    setTimeout(() => {
      onOpenProfileModal();
    }, 300);
  };

  return (
    <>
      <motion.nav 
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-slate-950/80 backdrop-blur-lg border-t border-slate-800/70 shadow-[0_-5px_20px_rgba(0,0,0,0.2)]"
        initial={{ y: 100 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 40 }}
      >
        <div className="flex justify-around items-center h-16">
          {navItems.map(item => {
            return (
              <motion.button 
                key={item.name}
                onClick={() => handleNavClick(item.action)}
                className="flex flex-col items-center justify-center text-slate-400 hover:text-[#E34234] focus:text-[#E34234] transition-colors w-1/5 pt-2 pb-1 focus:outline-none focus-visible:bg-slate-800 rounded-lg"
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
              >
                <i className={`${item.icon} text-xl`}></i>
                <span className="text-xs mt-1 font-medium tracking-wide">{item.name}</span>
              </motion.button>
            )
          })}
        </div>
      </motion.nav>
       <AboutActionSheet
        isOpen={isAboutSheetOpen}
        onClose={() => setIsAboutSheetOpen(false)}
        onOpenProfileModal={handleOpenProfileFromSheet}
      />
    </>
  );
};

export default MobileNav;