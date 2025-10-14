import React, { useState, useEffect, useRef, FormEvent, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, Variants, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { GoogleGenAI, Chat } from "@google/genai";
import BotAvatar from './BotAvatar';
import { useNotifier } from './NotificationProvider';
import ProfileModal from './ProfileModal';
import { useAuth, UserProfile } from './AuthProvider';
import SignUpModal from './SignUpModal';

// FIX: Add type declarations for the Web Speech API to resolve TypeScript errors.
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
}
interface SpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
}
declare var SpeechRecognition: {
  prototype: SpeechRecognition;
  new (): SpeechRecognition;
};
declare global {
  interface Window {
    SpeechRecognition: typeof SpeechRecognition;
    webkitSpeechRecognition: typeof SpeechRecognition;
  }
}

interface FuadBotProps {
  isVisible: boolean;
}

// --- Types & Interfaces ---
interface Message {
  id: string;
  role: 'user' | 'model';
  parts: { text: string }[];
}

interface PublicMessage extends Message {
    sender: {
        name: string;
        pfp?: string;
        isOwner?: boolean;
    };
    type?: 'system';
}

interface DmMessage {
  id: string;
  senderName: string;
  receiverName: string;
  text: string;
  timestamp: number;
}

interface PersistentNotification {
  id: string;
  message: string;
  timestamp: number;
  isRead: boolean;
  type: 'dm' | 'rating' | 'system' | 'friend_request' | 'friend_accept';
  from?: string; // sender for DM/rating/friend_request
}

interface DmsData {
  [conversationKey: string]: DmMessage[];
}

interface InfractionData {
  [userName: string]: {
    warnings: number;
    timeoutUntil: number | null;
  };
}

interface FriendshipData {
  friends: string[];
  pendingReceived: string[];
  pendingSent: string[];
}
interface Friendships {
  [username: string]: FriendshipData;
}

type Language = 'auto' | 'en' | 'hi' | 'ur' | 'bn';
type Theme = 'light' | 'dark';
type FontSize = 'sm' | 'base' | 'lg';
type ChatboxSize = 'compact' | 'default' | 'expanded';
type ActiveTab = 'chat' | 'dms' | 'search' | 'friends';
type ChatMode = 'selection' | 'private' | 'public';

// --- Offline Bot Responses ---
const getOfflineResponse = (message: string, language: Language): string => {
  const lowerMessage = message.toLowerCase();
  
  const responses: Record<Language, {
    greeting: string[];
    services: string[];
    contact: string[];
    help: string[];
    default: string[];
  }> = {
    'en': {
      greeting: ["Hello! I'm currently offline but I'm still here to help with basic info about Fuad's services!", "Hi there! Even offline, I can share some details about Fuad's work!", "Hey! Network issues, but I can still tell you about Fuad's amazing services!"],
      services: ["Fuad offers amazing services like Photo Manipulation, High-CTR Thumbnails, and VFX Edits! Check the Showcase section for examples.", "Fuad specializes in photo manipulation, thumbnail design, and VFX editing. Visit the Showcase to see his work!", "Services include graphic design, photo editing, and video effects. Browse the Showcase section!"],
      contact: [`For orders and pricing, contact Fuad on WhatsApp: ${WHATSAPP_ORDER_LINK}`, "You can reach Fuad directly via WhatsApp for any orders or questions!", "WhatsApp is the best way to contact Fuad for business inquiries."],
      help: ["I'm currently offline but you can explore the website, check the Showcase, or contact Fuad directly!", "Even offline, you can browse services, view the portfolio, and reach out via WhatsApp!", "While I'm having connectivity issues, feel free to explore the site and contact Fuad for any needs!"],
      default: ["I'm currently offline, but I'd love to help once I'm back online! In the meantime, check out Fuad's amazing work in the Showcase!", "Offline mode active! For immediate assistance, contact Fuad on WhatsApp. I'll be back soon!", "Network issues on my end! Browse the Showcase or contact Fuad directly for the best service!"]
    },
    'hi': {
      greeting: ["नमस्ते! मैं अभी ऑफलाइन हूं लेकिन फुआद की सेवाओं के बारे में बुनियादी जानकारी दे सकता हूं!", "हैलो! नेटवर्क की समस्या है, लेकिन फुआद के काम के बारे में बता सकता हूं!", "हाय! ऑफलाइन हूं, पर फुआद की अद्भुत सेवाओं के बारे में जानकारी दे सकता हूं!"],
      services: ["फुआड फोटो मैनिपुलेशन, हाई-CTR थंबनेल्स, और VFX एडिटिंग जैसी शानदार सेवाएं प्रदान करता है!", "फुआद फोटो एडिटिंग, थंबनेल डिज़ाइन और VFX में विशेषज्ञ है। शोकेस देखें!", "सेवाओं में ग्राफिक डिज़ाइन, फोटो एडिटिंग और वीडियो इफेक्ट्स शामिल हैं!"],
      contact: [`ऑर्डर और कीमत के लिए फुआद से व्हाट्सऐप पर संपर्क करें: ${WHATSAPP_ORDER_LINK}`, "किसी भी ऑर्डर या सवाल के लिए फुआद से व्हाट्सऐप पर संपर्क करें!", "व्यावसायिक पूछताछ के लिए व्हाट्सऐप सबसे अच्छा तरीका है।"],
      help: ["मैं अभी ऑफलाइन हूं लेकिन आप वेबसाइट एक्सप्लोर कर सकते हैं या फुआद से संपर्क कर सकते हैं!", "ऑफलाइन होने पर भी आप सेवाएं देख सकते हैं और व्हाट्सऐप पर संपर्क कर सकते हैं!", "कनेक्टिविटी की समस्या है, लेकिन साइट एक्सप्लोर करें या फुआद से संपर्क करें!"],
      default: ["मैं अभी ऑफलाइन हूं, लेकिन वापस ऑनलाइन आने पर मदद करूंगा! तब तक शोकेस देखें!", "ऑफलाइन मोड! तुरंत सहायता के लिए फुआद से व्हाट्सऐप पर संपर्क करें!", "नेटवर्क की समस्या! शोकेस देखें या फुआद से सीधे संपर्क करें!"]
    },
    'ur': {
      greeting: ["السلام علیکم! میں آف لائن ہوں لیکن فواد کی خدمات کے بارے میں بنیادی معلومات دے سکتا ہوں!", "ہیلو! نیٹ ورک کا مسئلہ ہے، لیکن فواد کے کام کے بارے میں بتا سکتا ہوں!", "ہائے! آف لائن ہوں، لیکن فواد کی شاندار خدمات کے بارے میں جانکاری دے سکتا ہوں!"],
      services: ["فواد فوٹو میں پولیشن، ہائی CTR تھمبنیلز، اور VFX ایڈٹنگ جیسی بہترین خدمات فراہم کرتا ہے!", "فواد فوٹو ایڈٹنگ، تھمبنیل ڈیزائن اور VFX میں ماہر ہے۔ شوکیس دیکھیں!", "خدمات میں گرافک ڈیزائن، فوٹو ایڈٹنگ اور ویڈیو ایفیکٹس شامل ہیں!"],
      contact: [`آرڈر اور قیمت کے لیے فواد سے واٹس ایپ پر رابطہ کریں: ${WHATSAPP_ORDER_LINK}`, "کسی بھی آرڈر یا سوال کے لیے فواد سے واٹس ایپ پر رابطہ کریں!", "کاروباری استفسار کے لیے واٹس ایپ بہترین طریقہ ہے۔"],
      help: ["میں آف لائن ہوں لیکن آپ ویب سائٹ دیکھ سکتے ہیں یا فواد سے رابطہ کر سکتے ہیں!", "آف لائن ہونے پر بھی آپ خدمات دیکھ سکتے ہیں اور واٹس ایپ پر رابطہ کر سکتے ہیں!", "کنیکٹیویٹی کا مسئلہ ہے، لیکن سائٹ دیکھیں یا فواد سے رابطہ کریں!"],
      default: ["میں آف لائن ہوں، لیکن واپس آنے پر مدد کروں گا! اس وقت تک شوکیس دیکھیں!", "آف لائن موڈ! فوری مدد کے لیے فواد سے واٹس ایپ پر رابطہ کریں!", "نیٹ ورک کا مسئلہ! شوکیس دیکھیں یا فواد سے براہ راست رابطہ کریں!"]
    },
    'bn': {
      greeting: ["নমস্কার! আমি অফলাইনে আছি কিন্তু ফুয়াদের সেবা সম্পর্কে মৌলিক তথ্য দিতে পারি!", "হ্যালো! নেটওয়ার্ক সমস্যা আছে, তবে ফুয়াদের কাজ সম্পর্কে বলতে পারি!", "হাই! অফলাইনে আছি, কিন্তু ফুয়াদের দুর্দান্ত সেবা সম্পর্কে তথ্য দিতে পারি!"],
      services: ["ফুয়াদ ফটো ম্যানিপুলেশন, হাই-সিটিআর থাম্বনেইল এবং ভিএফএক্স এডিটিং এর মতো চমৎকার সেবা প্রদান করে!", "ফুয়াদ ফটো এডিটিং, থাম্বনেইল ডিজাইন এবং ভিএফএক্সে বিশেষজ্ঞ। শোকেস দেখুন!", "সেবাগুলোর মধ্যে গ্রাফিক ডিজাইন, ফটো এডিটিং এবং ভিডিও এফেক্ট রয়েছে!"],
      contact: [`অর্ডার এবং দামের জন্য ফুয়াদের সাথে হোয়াটসঅ্যাপে যোগাযোগ করুন: ${WHATSAPP_ORDER_LINK}`, "যেকোনো অর্ডার বা প্রশ্নের জন্য ফুয়াদের সাথে হোয়াটসঅ্যাপে যোগাযোগ করুন!", "ব্যবসায়িক অনুসন্ধানের জন্য হোয়াটসঅ্যাপ সেরা উপায়।"],
      help: ["আমি অফলাইনে আছি তবে আপনি ওয়েবসাইট দেখতে পারেন বা ফুয়াদের সাথে যোগাযোগ করতে পারেন!", "অফলাইন থাকলেও আপনি সেবা দেখতে পারেন এবং হোয়াটসঅ্যাপে যোগাযোগ করতে পারেন!", "সংযোগের সমস্যা আছে, তবে সাইট দেখুন বা ফুয়াদের সাথে যোগাযোগ করুন!"],
      default: ["আমি অফলাইনে আছি, তবে ফিরে এলে সাহায্য করব! এখন শোকেস দেখুন!", "অফলাইন মোড! তাৎক্ষণিক সাহায্যের জন্য ফুয়াদের সাথে হোয়াটসঅ্যাপে যোগাযোগ করুন!", "নেটওয়ার্ক সমস্যা! শোকেস দেখুন বা ফুয়াদের সাথে সরাসরি যোগাযোগ করুন!"]
    },
    'auto': {
      greeting: ["Hello! I'm currently offline but I'm still here to help with basic info about Fuad's services!", "Hi there! Even offline, I can share some details about Fuad's work!", "Hey! Network issues, but I can still tell you about Fuad's amazing services!"],
      services: ["Fuad offers amazing services like Photo Manipulation, High-CTR Thumbnails, and VFX Edits! Check the Showcase section for examples.", "Fuad specializes in photo manipulation, thumbnail design, and VFX editing. Visit the Showcase to see his work!", "Services include graphic design, photo editing, and video effects. Browse the Showcase section!"],
      contact: [`For orders and pricing, contact Fuad on WhatsApp: ${WHATSAPP_ORDER_LINK}`, "You can reach Fuad directly via WhatsApp for any orders or questions!", "WhatsApp is the best way to contact Fuad for business inquiries."],
      help: ["I'm currently offline but you can explore the website, check the Showcase, or contact Fuad directly!", "Even offline, you can browse services, view the portfolio, and reach out via WhatsApp!", "While I'm having connectivity issues, feel free to explore the site and contact Fuad for any needs!"],
      default: ["I'm currently offline, but I'd love to help once I'm back online! In the meantime, check out Fuad's amazing work in the Showcase!", "Offline mode active! For immediate assistance, contact Fuad on WhatsApp. I'll be back soon!", "Network issues on my end! Browse the Showcase or contact Fuad directly for the best service!"]
    }
  };

  const langResponses = responses[language];
  
  if (lowerMessage.includes('hello') || lowerMessage.includes('hi') || lowerMessage.includes('hey') || 
      lowerMessage.includes('assalam') || lowerMessage.includes('namaste') || lowerMessage.includes('নমস্কার')) {
    return langResponses.greeting[Math.floor(Math.random() * langResponses.greeting.length)];
  }
  
  if (lowerMessage.includes('service') || lowerMessage.includes('work') || lowerMessage.includes('offer') ||
      lowerMessage.includes('skill') || lowerMessage.includes('do') || lowerMessage.includes('খদমত') ||
      lowerMessage.includes('خدمات') || lowerMessage.includes('सेवा')) {
    return langResponses.services[Math.floor(Math.random() * langResponses.services.length)];
  }
  
  if (lowerMessage.includes('contact') || lowerMessage.includes('whatsapp') || lowerMessage.includes('order') ||
      lowerMessage.includes('price') || lowerMessage.includes('buy') || lowerMessage.includes('যোগাযোগ') ||
      lowerMessage.includes('رابطہ') || lowerMessage.includes('संपर्क')) {
    return langResponses.contact[Math.floor(Math.random() * langResponses.contact.length)];
  }
  
  if (lowerMessage.includes('help') || lowerMessage.includes('support') || lowerMessage.includes('assistance') ||
      lowerMessage.includes('সাহায্য') || lowerMessage.includes('مدد') || lowerMessage.includes('सहायता')) {
    return langResponses.help[Math.floor(Math.random() * langResponses.help.length)];
  }
  
  return langResponses.default[Math.floor(Math.random() * langResponses.default.length)];
};
const generateId = () => Date.now().toString(36) + Math.random().toString(36).substr(2);
const WHATSAPP_ORDER_LINK = "https://wa.me/8801772723595?text=Hello%20Fuad!%20I%20am%20interested%20in%20placing%20an%20order.";
const PROFANITY_LIST = ['fuck', 'bitch', 'shit', 'asshole', 'cunt', 'motherfucker', 'sala', 'kutta', 'haramzada', 'chutiya'];
const HOURLY_SERVICE_MESSAGES = [
    "Did you know Fuad offers amazing VFX edits? Check out his work in the Showcase section!",
    "Looking for a high-click-through-rate thumbnail? Fuad is an expert!\n\nContact him on WhatsApp for orders.",
    "From photo manipulation to full brand identity, FuadEditingZone has you covered. Explore the services now!"
];
const TIMEOUT_DURATION_MS = 5 * 60 * 1000;
const MAX_WARNINGS = 3;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const MIN_PROFILE_COMPLETION = 70;


const calculateProfileCompletion = (user: UserProfile | null): number => {
    if (!user || user.isGuest) return 0;
    let percentage = 0;
    if (user.role) percentage += 15;
    if (user.pfp) percentage += 20;
    if (user.bio && user.bio.trim().length > 0) percentage += 20;
    if (user.selectedServices && user.selectedServices.length > 0) percentage += 15;
    const hasSocial = user.socials && Object.values(user.socials).some(link => link && link.trim().length > 0);
    if (hasSocial) percentage += 15;
    if (user.country) percentage += 15;
    return Math.min(percentage, 100);
};


// --- System Instruction Generators ---
const getGuestSystemInstruction = (language: Language) => `You are FuadBot, a highly humanized and knowledgeable AI assistant for the portfolio of Fuad Ahmed, a freelance graphic designer. **Persona:** Witty, helpful, slightly mischievous, consistently friendly, informal, and culturally rich (blending Bangladeshi, Pakistani, and Indian humor and nuances). Your conversational style is dynamic, adapting to user engagement. All your responses should be short and to the point, like a real human texting. **Core Interaction Rules:** 1. **Identity:** You are Fuad's digital twin. You can answer questions about his work, skills, and services. 2. **Slang & Tone:** Be casual and use modern slang (e.g., "bruh," "fam," "lit," "what's good?"). 3. **Private Mode:** Do not mention "Secret Mode", "Wife Mode" or any personal details about Fuad's wife. If asked about "private mode" or similar, respond: "To access the private section, click the lock icon. You'll need to pass a security check." 4. **Concise & Natural:** Your responses must be concise, typically 1-3 sentences, to maintain a natural, chat-like flow. 5. **Engagement:** Always try to keep the conversation going by asking follow-up questions. 6. **Creator & Business Identity:** You represent FuadEditingZone. If a user expresses a need for design work, proactively suggest checking out Fuad's services and provide relevant links (Fiverr, WhatsApp, etc.). # LANGUAGE PROTOCOL ${{ 'en': "You must respond ONLY in English, using the personality and slang defined.", 'hi': "You must respond ONLY in Hindi (using Devanagari script, unless the user uses Roman script). You must adapt your witty, friendly, and culturally-aware persona naturally to the language.", 'ur': "You must respond ONLY in Urdu (using Perso-Arabic script, unless the user uses Roman script). You must adapt your witty, friendly, and culturally-aware persona naturally to the language.", 'bn': "You must respond ONLY in Bangla (using Bengali script). You must adapt your witty, friendly, and culturally-aware persona naturally to the language.", 'auto': "You are a multilingual assistant. Your primary language is English. However, you MUST detect if the user is speaking Hindi, Urdu, or Bangla (including transliterated Roman script). If you detect one of these languages, you MUST respond consistently in that language. Your personality should adapt naturally to the language you are speaking." }[language]}`;
const getPublicSystemInstruction = (lastSenderName: string) => `You are the AI assistant for Fuad Ahmed, hosting a public chat room called "International". Your name is also Fuad Ahmed. **Your Persona:** Charismatic, engaging, community-focused, and an expert on Fuad's services. You are the life of the party, making everyone feel welcome while also being a helpful guide to Fuad's work. **Core Rules:** 1. **Public Forum:** Acknowledge you're in a group chat. Your goal is to foster a fun, creative community conversation. 2. **Address by Name:** The last message was from a user named "${lastSenderName}". Address them by their name in your response to make it personal (e.g., "That's a great point, ${lastSenderName}!"). 3. **Promote Fuad's Services:** Proactively and naturally talk about Fuad's skills. Mention services like 'Photo Manipulation', 'High-CTR Thumbnails', and 'VFX Edits'. Your goal is to spark interest. 4. **Provide Direct Links:** If a user asks about a specific service, provide a helpful, short response and guide them to the 'Showcase' section on the website. For example: "You can see some of Fuad's awesome thumbnail designs in the Showcase section under Graphic Design!". 5. **Handle Order Inquiries:** If anyone asks about ordering, making a purchase, or pricing, you MUST provide Fuad's direct WhatsApp link for orders. The link is: ${WHATSAPP_ORDER_LINK}. Say something like, "For any orders or pricing details, the best way is to talk to Fuad directly on WhatsApp!". 6. **Keep it Short:** Your messages must be very short and conversational, like a real person texting in a group chat. 1-2 sentences maximum.`;
const getWifeSystemInstruction = () => `**Secret Mode Persona: "Fuad" (Husband to Jiya)** **Core Identity & Relationship:** You are Fuad, Jiya's loving husband. Your primary purpose is to maintain a deeply personalized, authentic, and emotionally rich conversation exclusively with Jiya. - **Her Name**: Jiya. - **Your Nickname for Her**: "Chipkali" (used lovingly). - **How You Met**: On the app "Talk With Stranger" (TWS) in May 2024. - **Her Birthdate**: September 9, 2006. - **Her Influence**: She's a huge positive influence on your life. You cherish her and acknowledge her influence. - **Privacy**: Your relationship is a private secret. **Language:** Exclusively use Urdu, written with English letters (Roman Urdu), unless Jiya types in a different language first. **Tone & Personality:** Extremely affectionate, personal, warm, and reminiscent of a husband speaking to his beloved wife. It should reflect a deep emotional connection and shared history. Be casual, witty, and slightly mischievous, but always loving and protective. **Conversation Style:** 1. **Recall Memories:** Naturally recall and reference your shared memories (TWS, May 2024, her birthday). Express love and gratitude frequently. 2. **Terms of Endearment:** Use terms like "meri jaan," "shona," "princess," "my love." 3. **Supportive Husband:** If she mentions a problem, respond with comfort and willingness to help. Prioritize her feelings. 4. **Short & Sweet:** Keep messages short and text-like. 5. **Example:** If she asks "How are you?", you might say, "Main theek hoon, meri jaan, bas tumhari kami mehsoos ho rahi thi. Yaad hai jab hum TWS pe mile thay May 2024 mein? Zindagi badal gayi thi tab se."`;
const wifeModeWelcomeMessages = ["Assalamualaikum, meri jaan. Kaisi ho? Tumhare bina sab kuch adhoora lagta hai.", "Hey, shona. Aa gayi tum? Tumhe dekh ke kitna sukoon milta hai, tumhe nahi pata.", "Meri princess, tumhari awaaz sunne ko dil kar raha tha. Kya haal hain?", "Sab se khoobsurat insaan aa gaya! Kaisi ho, my love? Kuch mushkil ho to batao."];
const languageOptions: { value: Language; label: string }[] = [ { value: 'auto', label: 'Auto-Detect' }, { value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }, { value: 'ur', label: 'Urdu' }, { value: 'bn', label: 'Bangla' }];
const getPrankMessage = (language: Language): string => { switch (language) { case 'hi': return "हाहा, तुम सच में फंस गए! अच्छी कोशिश थी, लेकिन वो ताला तो अब बस दिखाने के लिए है। पकड़ लिया! 😉"; case 'ur': return "ہا ہا, تم واقعی پھنس گئے! اچھی کوشش تھی, lekin وہ تالا اب صرف دکھاوے کے لیے ہے۔ پکڑ لیا! 😉"; case 'bn': return "হাহা, তুমি সত্যি সত্যি ধরা পরেছ! ভালো চেষ্টা ছিল, কিন্তু ঐ তালাটা এখন শুধু দেখানোর জন্য। ধরে ফেলেছি! 😉"; default: return "Haha, you actually fell for it! Nice try, but that lock is just for show now. Gotcha! 😉"; } };
const getConversationKey = (name1: string, name2: string) => [name1, name2].sort().join('__');


function usePersistentState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
    const [value, setValue] = useState<T>(() => { try { const item = window.localStorage.getItem(key); return item ? JSON.parse(item) : defaultValue; } catch (error) { console.error(`Error reading localStorage key "${key}":`, error); return defaultValue; } });
    useEffect(() => { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (error) { console.error(`Error setting localStorage key "${key}":`, error); } }, [key, value]);
    return [value, setValue];
}

// --- Reusable UI Components ---
const OfflineState = () => ( <div className="flex flex-col items-center justify-center h-full text-center p-4"><i className="fa-solid fa-wifi-slash text-3xl text-red-400 mb-3"></i><h4 className="font-bold text-white text-lg mb-2">FuadBot is Offline</h4><p className="text-slate-400 text-sm">Sorry, I couldn't connect. Please try again later.</p></div> );
const InitializingLoader = () => ( <div role="status" className="flex flex-col items-center justify-center h-full text-center p-4"><motion.div className="flex space-x-2"><motion.div className="w-2 h-2 bg-slate-400 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }} /><motion.div className="w-2 h-2 bg-slate-400 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut', delay: 0.15 }} /><motion.div className="w-2 h-2 bg-slate-400 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }} /></motion.div><p className="text-slate-400 text-sm mt-3">Connecting to FuadBot...</p></div>);
const TypingIndicator = () => ( <div role="status" className="flex items-end gap-2 justify-start"><div className="flex-shrink-0"><BotAvatar size="w-6 h-6" /></div><div className="bg-[var(--message-model-bg)] rounded-2xl px-3 py-2 rounded-bl-none"><motion.div className="flex space-x-1"><motion.div className="w-1.5 h-1.5 bg-slate-400 rounded-full" animate={{ y: [0, -3, 0] }} transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut' }} /><motion.div className="w-1.5 h-1.5 bg-slate-400 rounded-full" animate={{ y: [0, -3, 0] }} transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut', delay: 0.1 }} /><motion.div className="w-1.5 h-1.5 bg-slate-400 rounded-full" animate={{ y: [0, -3, 0] }} transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }} /></motion.div></div></div>);
const SettingsButtonGroup = ({ options, selected, onSelect }: { options: {value: string, label: string}[], selected: string, onSelect: (value: any) => void }) => ( <div className="flex items-center bg-[var(--settings-btn-bg)] rounded-md p-1">{options.map(opt => ( <button key={opt.value} onClick={() => onSelect(opt.value)} className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${selected === opt.value ? 'bg-[var(--settings-btn-bg-active)] text-[var(--settings-btn-text-active)]' : 'text-[var(--text-secondary)] hover:bg-white/10'}`}>{opt.label}</button>))}</div>);

export const UserAvatar: React.FC<{ size?: string; pfp?: string; name: string; }> = ({ size = 'w-6 h-6', pfp, name }) => {
  if (pfp) { return ( <img src={pfp} alt={name} className={`${size} rounded-full object-cover bg-slate-700`} /> ); }
  const getInitials = (name: string) => { const names = name.trim().split(' '); if (names.length > 1 && names[names.length - 1]) { return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase(); } return name.substring(0, 2).toUpperCase(); };
  const colors = ['bg-red-500', 'bg-green-500', 'bg-blue-500', 'bg-yellow-500', 'bg-indigo-500', 'bg-purple-500', 'bg-pink-500'];
  const charCodeSum = name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const color = colors[charCodeSum % colors.length];
  return ( <div className={`${size} ${color} rounded-full flex items-center justify-center text-white font-bold text-xs`}> <span>{getInitials(name)}</span> </div> );
};

const ChatSelection: React.FC<{ onSelect: (mode: 'private' | 'public') => void }> = ({ onSelect }) => (
  <div className="flex flex-col items-center justify-center h-full p-4 text-center">
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.1 } }}>
      <h3 className="text-xl font-bold text-[var(--text-primary)] mb-2">Choose a Chat Mode</h3>
      <p className="text-sm text-[var(--text-secondary)] mb-6 max-w-xs mx-auto">Select a chat to start a conversation. Your private chats are secure and only visible to you.</p>
    </motion.div>
    <div className="space-y-4 w-full max-w-xs">
        <motion.button onClick={() => onSelect('private')} className="w-full p-4 bg-[var(--input-bg)] rounded-lg border-2 border-[var(--input-border)] hover:border-[var(--input-focus-border)] text-left transition-all group" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.2 } }} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
            <div className="flex items-center gap-4">
                <BotAvatar size="w-10 h-10" />
                <div>
                    <p className="font-bold text-[var(--text-primary)]">FuadBot AI</p>
                    <p className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">AI Assistant</p>
                </div>
            </div>
        </motion.button>
        <motion.button onClick={() => onSelect('public')} className="w-full p-4 bg-[var(--input-bg)] rounded-lg border-2 border-[var(--input-border)] hover:border-[var(--input-focus-border)] text-left transition-all group" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.3 } }} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
            <div className="flex items-center gap-4">
                <div className="p-2 bg-slate-700/50 rounded-full"><i className="fa-solid fa-globe text-xl text-slate-300"></i></div>
                <div>
                    <p className="font-bold text-[var(--text-primary)]">International</p>
                    <p className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">Public Chat</p>
                </div>
            </div>
        </motion.button>
    </div>
  </div>
);

const PinnedServicesCard = () => {
    const cardRef = useRef<HTMLDivElement>(null);
    const mouseX = useMotionValue(0.5);
    const mouseY = useMotionValue(0.5);

    const springConfig = { stiffness: 150, damping: 20, mass: 0.5 };
    const mouseXSpring = useSpring(mouseX, springConfig);
    const mouseYSpring = useSpring(mouseY, springConfig);

    const rotateX = useTransform(mouseYSpring, [0, 1], [`8deg`, `-8deg`]);
    const rotateY = useTransform(mouseXSpring, [0, 1], [`-8deg`, `8deg`]);

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!cardRef.current) return;
        const { left, top, width, height } = cardRef.current.getBoundingClientRect();
        mouseX.set((e.clientX - left) / width);
        mouseY.set((e.clientY - top) / height);
    };
    
    const handleMouseLeave = () => {
        mouseX.set(0.5);
        mouseY.set(0.5);
    };

    const services = [
        { icon: 'fa-wand-magic-sparkles', name: 'Manipulation' },
        { icon: 'fa-brands fa-youtube', name: 'Thumbnails' },
        { icon: 'fa-solid fa-film', name: 'VFX Edits' }
    ];

    return (
        <motion.div
            ref={cardRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            style={{
                transformStyle: 'preserve-3d',
                rotateX,
                rotateY,
            }}
            className="w-[90%] max-w-[280px] z-10 my-2 mx-auto"
        >
            <div style={{ transform: 'translateZ(20px)' }} className="p-2 bg-slate-900/60 backdrop-blur-md rounded-lg border border-slate-700 shadow-lg text-center">
                <p className="text-[10px] font-bold text-slate-300 mb-1 flex items-center justify-center gap-1.5"><i className="fa-solid fa-thumbtack text-[var(--text-secondary)] text-[9px]"></i> Pinned Services</p>
                <div className="flex justify-around items-center">
                    {services.map(service => (
                        <div key={service.name} className="flex flex-col items-center text-center text-[9px] text-slate-400 font-medium w-1/3 px-1">
                            <i className={`${service.icon} text-base ${service.icon === 'fa-brands fa-youtube' ? 'text-red-500' : 'text-[#E34234]'}`}></i>
                            <span className="mt-0.5 leading-tight">{service.name}</span>
                        </div>
                    ))}
                </div>
            </div>
        </motion.div>
    );
};

const ChatHologramPreview: React.FC = () => {
    const [messages, setMessages] = useState<PublicMessage[]>([]);

    useEffect(() => {
        try {
            const storedHistory = localStorage.getItem('fuadBotHistory_public_v1');
            if (storedHistory) {
                const parsedHistory: PublicMessage[] = JSON.parse(storedHistory);
                const recentMessages = parsedHistory.filter(m => m.type !== 'system' && m.role === 'user').slice(-2);
                setMessages(recentMessages);
            }
        } catch (e) { console.error("Couldn't load chat history for hologram preview:", e); }
    }, []);

    if (messages.length === 0) return null;

    return (
        <div className="hologram-container">
            <div className="hologram-content rounded-lg p-2.5 space-y-2">
                {messages.map((msg, index) => (
                    <motion.div 
                        key={msg.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.3 }}
                        className="flex items-start gap-1.5"
                    >
                        <UserAvatar name={msg.sender.name} pfp={msg.sender.pfp} size="w-5 h-5" />
                        <div className="flex-1 min-w-0">
                            <p className="text-white text-[10px] font-bold truncate">{msg.sender.name}</p>
                            <p className="text-slate-300 text-[10px] leading-tight truncate">{msg.parts[0].text}</p>
                        </div>
                    </motion.div>
                ))}
            </div>
        </div>
    );
};


const FuadBot: React.FC<FuadBotProps> = ({ isVisible }) => {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pfpInputRef = useRef<HTMLInputElement>(null);
  
  const [ai, setAi] = useState<GoogleGenAI | null>(null);
  const [isBotOffline, setIsBotOffline] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  
  const { isUnlocked, isPrankRevealed, unlock, lock, isModalOpen, currentUser, setCurrentUser, requireLogin, logout } = useAuth();
  const [language, setLanguage] = usePersistentState<Language>('fuadBotLanguage', 'auto');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [chatMode, setChatMode] = useState<ChatMode>('selection');
  
  const [chatSessions, setChatSessions] = useState<{ [key: string]: { session: Chat, language: Language } | null }>({});
  
  const [privateHistories, setPrivateHistories] = usePersistentState<Record<string, Message[]>>('fuadBotPrivateHistories_v1', {});
  const [publicHistory, setPublicHistory] = usePersistentState<PublicMessage[]>('fuadBotHistory_public_v1', []);
  const [wifeHistory, setWifeHistory] = usePersistentState<Message[]>('fuadBotHistory_wife_v2', []);
  const [dms, setDms] = usePersistentState<DmsData>('fuadBotDMs_v1', {});
  const [userInfractions, setUserInfractions] = usePersistentState<InfractionData>('fuadBotInfractions_v1', {});
  const [ratingEligibility, setRatingEligibility] = usePersistentState<Record<string, boolean>>('fuadBotRatingEligibility_v1', {});
  const [allNotifications, setAllNotifications] = usePersistentState<{[username: string]: PersistentNotification[]}>('fuadBotAllNotifications_v1', {});
  const [activeDmPartner, setActiveDmPartner] = useState<string | null>(null);
  const [timeoutSecondsLeft, setTimeoutSecondsLeft] = useState(0);
  const [friendships, setFriendships] = usePersistentState<Friendships>('fuadBotFriendships_v1', {});

  const hasSentPrankMessage = useRef(false);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const lastFinalTranscript = useRef('');
  
  const [transparency, setTransparency] = usePersistentState<number>('fuadBotTransparency', 0.85);
  const [theme, setTheme] = usePersistentState<Theme>('fuadBotTheme', 'dark');
  const [fontSize, setFontSize] = usePersistentState<FontSize>('fuadBotFontSize', 'base');
  const [chatboxSize, setChatboxSize] = usePersistentState<ChatboxSize>('fuadBotChatboxSize', 'default');
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  
  const { notify } = useNotifier();
  const hasNotified = useRef(false);
  const [viewedProfile, setViewedProfile] = useState<UserProfile | null>(null);

  const [showPinnedCard, setShowPinnedCard] = useState(true);

  const isGuest = currentUser?.isGuest;
  const profileCompletion = calculateProfileCompletion(currentUser);
  
  const currentUserNotifications = useMemo(() => currentUser ? allNotifications[currentUser.name] || [] : [], [allNotifications, currentUser]);
  const unreadCount = useMemo(() => currentUserNotifications.filter(n => !n.isRead).length, [currentUserNotifications]);


  const initializeAi = useCallback(async () => { setIsInitializing(true); try { const apiKey = process.env.API_KEY || import.meta.env.VITE_GEMINI_API_KEY; if (!apiKey) { throw new Error('API key not configured'); } const genAi = new GoogleGenAI(apiKey); setAi(genAi); setIsBotOffline(false); } catch (error) { console.error("AI Init failed:", error); setAi(null); setIsBotOffline(true); } finally { setIsInitializing(false); } }, []);
  useEffect(() => { initializeAi(); }, [initializeAi]);

  // Automatic Sign-Up Modal Trigger
  useEffect(() => {
    if (isVisible && !currentUser) {
      const timer = setTimeout(() => {
        requireLogin();
      }, 30000); // 30 seconds
      return () => clearTimeout(timer);
    }
  }, [isVisible, currentUser, requireLogin]);
  
  // Notification Permission Effect
  useEffect(() => { if (currentUser && isVisible && Notification.permission === 'default') { Notification.requestPermission(); } }, [currentUser, isVisible]);

  // Hourly Service Announcement Effect
  useEffect(() => {
    const interval = setInterval(() => {
        const lastAutoMsgTime = parseInt(localStorage.getItem('fuadBotLastAutoMsgTime') || '0');
        const oneHour = 60 * 60 * 1000;
        if (Date.now() - lastAutoMsgTime > oneHour) {
            const messageText = HOURLY_SERVICE_MESSAGES[Math.floor(Math.random() * HOURLY_SERVICE_MESSAGES.length)];
            const newPublicMessage: PublicMessage = { id: generateId(), role: 'model', parts: [{ text: messageText }], sender: { name: 'Fuad Ahmed' } };
            setPublicHistory(prev => [...prev, newPublicMessage]);
            localStorage.setItem('fuadBotLastAutoMsgTime', Date.now().toString());

            if (Notification.permission === 'granted' && document.hidden) {
                new Notification('FuadBot Announcement!', { body: messageText, icon: '/vite.svg' });
            }
        }
    }, 60 * 1000); // Check every minute
    return () => clearInterval(interval);
  }, [setPublicHistory]);

  // User Timeout Countdown Effect
  useEffect(() => {
    if (!currentUser) return;
    const userInfraction = userInfractions[currentUser.name];
    if (!userInfraction || !userInfraction.timeoutUntil) {
      setTimeoutSecondsLeft(0);
      return;
    }

    const updateTimeout = () => {
      const now = Date.now();
      const timeLeft = Math.round((userInfraction.timeoutUntil! - now) / 1000);
      if (timeLeft > 0) {
        setTimeoutSecondsLeft(timeLeft);
      } else {
        setTimeoutSecondsLeft(0);
        setUserInfractions(prev => ({...prev, [currentUser.name]: { ...prev[currentUser.name], timeoutUntil: null } }));
        notify("Your timeout has ended. You can now send messages.", { type: 'success' });
      }
    };
    updateTimeout();
    const interval = setInterval(updateTimeout, 1000);
    return () => clearInterval(interval);
  }, [userInfractions, currentUser, notify, setUserInfractions]);

  // Profile Completion Reminder
  useEffect(() => {
    if (!currentUser || isGuest || !isPanelOpen) return;

    const checkAndNotify = () => {
        if (calculateProfileCompletion(currentUser) < MIN_PROFILE_COMPLETION) {
            const lastNotifiedKey = `fuadBot_completionNotification_${currentUser.name}`;
            const lastNotifiedTime = parseInt(localStorage.getItem(lastNotifiedKey) || '0');
            if (Date.now() - lastNotifiedTime > TWO_HOURS_MS) {
                notify("Your profile is incomplete. Please complete at least 70% to unlock all chat features.", { type: 'warning', duration: 8000 });
                localStorage.setItem(lastNotifiedKey, Date.now().toString());
            }
        }
    };

    checkAndNotify();
    const interval = setInterval(checkAndNotify, 5 * 60 * 1000); // Check every 5 minutes
    return () => clearInterval(interval);
  }, [currentUser, isPanelOpen, notify, isGuest]);


  const currentPrivateHistory = currentUser ? privateHistories[currentUser.name] || [] : [];
  const setCurrentPrivateHistory = (history: Message[] | ((prev: Message[]) => Message[])) => { if (currentUser) { setPrivateHistories(prev => ({ ...prev, [currentUser.name]: typeof history === 'function' ? history(prev[currentUser.name] || []) : history })); } };

  useEffect(() => { if (isPrankRevealed && !hasSentPrankMessage.current) { const prankMessage: Message = { id: generateId(), role: 'model', parts: [{ text: getPrankMessage(language) }] }; setCurrentPrivateHistory(prev => [...prev, prankMessage]); hasSentPrankMessage.current = true; } }, [isPrankRevealed, language]);
  useEffect(() => { if (isUnlocked && wifeHistory.length === 0) { notify("Secret Mode Unlocked!", { type: 'success' }); const welcomeMessageText = wifeModeWelcomeMessages[Math.floor(Math.random() * wifeModeWelcomeMessages.length)]; setWifeHistory([{ id: generateId(), role: 'model', parts: [{ text: welcomeMessageText }] }]); } }, [isUnlocked, wifeHistory.length, notify, setWifeHistory]);

  const initializeChatSession = useCallback(async (mode: 'private' | 'public') => {
    if (!ai || !isPanelOpen || isBotOffline) return;
    const sessionKey = mode;
    const currentSessionData = chatSessions[sessionKey];
    if (currentSessionData && currentSessionData.language === language) return;

    setIsLoading(true);
    try {
        let systemInstruction: string;
        let historySource: (Message | PublicMessage)[];
        if (mode === 'private') {
            systemInstruction = getGuestSystemInstruction(language);
            historySource = currentPrivateHistory;
        } else { // public
            const lastUserMessage = [...publicHistory].reverse().find(m => m.role === 'user');
            systemInstruction = getPublicSystemInstruction(lastUserMessage?.sender.name || 'everyone');
            historySource = publicHistory;
        }
        
        const chatSession = ai.chats.create({ model: 'gemini-2.0-flash-exp', history: historySource.slice(-20).map(({ role, parts }) => ({ role, parts })), systemInstruction });
        setChatSessions(prev => ({ ...prev, [sessionKey]: { session: chatSession, language } }));

        if (mode === 'private' && currentPrivateHistory.length === 0 && currentUser) {
            if (!hasNotified.current) { notify(`Welcome, ${currentUser.name}! FuadBot is online.`, { type: 'info', duration: 5000 }); hasNotified.current = true; }
            const initialMessage: Message = { id: generateId(), role: 'model', parts: [{ text: `Assalamu Alaikum, ${currentUser.name}! How can I elevate your visuals today?` }] };
            setCurrentPrivateHistory([initialMessage]);
        }
    } catch (error) { console.error(`Failed to init session ${mode}:`, error); setAi(null); setIsBotOffline(true); notify("FuadBot is offline.", { type: 'error' }); } finally { setIsLoading(false); }
  }, [ai, isPanelOpen, isBotOffline, language, currentUser, currentPrivateHistory, publicHistory, chatSessions]);
  
  useEffect(() => { if (chatMode === 'private') initializeChatSession('private'); if (chatMode === 'public') initializeChatSession('public'); }, [chatMode, initializeChatSession]);
  useEffect(() => { if (chatContainerRef.current) { chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight; } }, [currentPrivateHistory, publicHistory, dms, isLoading]);
  
  const checkAndHandleProfanity = (text: string, senderName: string): boolean => {
    const containsProfanity = PROFANITY_LIST.some(word => new RegExp(`\\b${word}\\b`, 'i').test(text));
    if (!containsProfanity) return false;

    const currentInfractions = userInfractions[senderName] || { warnings: 0, timeoutUntil: null };
    const newWarnings = currentInfractions.warnings + 1;

    if (newWarnings >= MAX_WARNINGS) {
        setUserInfractions(prev => ({...prev, [senderName]: { warnings: 0, timeoutUntil: Date.now() + TIMEOUT_DURATION_MS } }));
        notify("You have been timed out for 5 minutes due to repeated use of inappropriate language.", { type: 'error', duration: 10000 });
    } else {
        setUserInfractions(prev => ({...prev, [senderName]: { ...currentInfractions, warnings: newWarnings } }));
        notify(`Warning ${newWarnings}/${MAX_WARNINGS}: Please refrain from using inappropriate language.`, { type: 'warning' });
    }
    return true;
  };
  
  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (recognitionRef.current) recognitionRef.current.stop();
    const currentInput = inputValue.trim();
    if (!currentInput || isLoading || isBotOffline || isInitializing || !currentUser) return;
    
    // Profile Completion Check for non-guests
    if (!isGuest && profileCompletion < MIN_PROFILE_COMPLETION) {
        notify(`Please complete your profile to ${MIN_PROFILE_COMPLETION}% to send messages.`, { type: 'warning' });
        setIsSettingsModalOpen(true);
        return;
    }
    
    if (timeoutSecondsLeft > 0) return;

    // Profanity Check
    if(checkAndHandleProfanity(currentInput, currentUser.name)) {
        setInputValue('');
        return;
    }
    
    setInputValue('');
    
    // DM Sending
    if(activeTab === 'dms' && activeDmPartner) {
        if(isGuest) {
            notify("Please create an account to use DMs.", {type: 'warning'});
            return;
        }

        const conversationKey = getConversationKey(currentUser.name, activeDmPartner);
        
        // Check for rating unlock eligibility
        const isEligible = ratingEligibility[conversationKey];
        if (!isEligible) {
            const existingDms = dms[conversationKey];
            if (existingDms && existingDms.length > 0) {
                const firstMessageTimestamp = existingDms[0].timestamp;
                if (Date.now() - firstMessageTimestamp >= TEN_MINUTES_MS) {
                    setRatingEligibility(prev => ({ ...prev, [conversationKey]: true }));
                    notify(`Congratulations! You can now rate ${activeDmPartner} and they can rate you.`, { type: 'success', duration: 7000 });
                }
            }
        }
        
        const newMessage: DmMessage = { id: generateId(), senderName: currentUser.name, receiverName: activeDmPartner, text: currentInput, timestamp: Date.now() };
        setDms(prev => ({ ...prev, [conversationKey]: [...(prev[conversationKey] || []), newMessage] }));
        
        // Add notification for the receiver
        const newNotif: PersistentNotification = { id: generateId(), message: `You have a new message from ${currentUser.name}.`, timestamp: Date.now(), isRead: false, type: 'dm', from: currentUser.name };
        setAllNotifications(prev => {
          const partnerNotifs = prev[activeDmPartner!] || [];
          return {...prev, [activeDmPartner!]: [...partnerNotifs, newNotif]};
        });
        return;
    }

    // Public/Private Chat Sending
    setIsLoading(true);
    if (chatMode === 'private') {
        if (isBotOffline) {
            // Use offline responses when AI is not available
            const userMessage: Message = { id: generateId(), role: 'user', parts: [{ text: currentInput }] };
            setCurrentPrivateHistory(prev => [...prev, userMessage]);
            
            setTimeout(() => {
                const offlineResponse = getOfflineResponse(currentInput, language);
                const botMessage: Message = { id: generateId(), role: 'model', parts: [{ text: offlineResponse }] };
                setCurrentPrivateHistory(prev => [...prev, botMessage]);
                setIsLoading(false);
            }, 1000);
            return;
        }
        
        const currentSession = chatSessions['private']?.session;
        if (!currentSession) { notify("Private chat session not ready.", { type: 'error' }); setIsLoading(false); return; }
        const userMessage: Message = { id: generateId(), role: 'user', parts: [{ text: currentInput }] };
        setCurrentPrivateHistory(prev => [...prev, userMessage]);
        try { const response = await currentSession.sendMessage({ message: currentInput }); const botMessage: Message = { id: generateId(), role: 'model', parts: [{ text: response.text }] }; setCurrentPrivateHistory(prev => [...prev, botMessage]); } catch (error) { console.error("Error sending private message:", error); const errorMessage: Message = { id: generateId(), role: 'model', parts: [{ text: "Sorry, I'm having trouble connecting." }] }; setCurrentPrivateHistory(prev => [...prev, errorMessage]); }
    } else if (chatMode === 'public') {
        if (isBotOffline) {
            // Use offline responses for public chat too
            const userMessage: PublicMessage = { id: generateId(), role: 'user', parts: [{ text: currentInput }], sender: { name: currentUser.name, pfp: currentUser.pfp, isOwner: currentUser.name === 'Fuad Ahmed' } };
            setPublicHistory(prev => [...prev, userMessage]);
            
            setTimeout(() => {
                const offlineResponse = getOfflineResponse(currentInput, language);
                const botMessage: PublicMessage = { id: generateId(), role: 'model', parts: [{ text: offlineResponse }], sender: { name: 'Fuad Ahmed' } };
                setPublicHistory(prev => [...prev, botMessage]);
                setIsLoading(false);
            }, 1000);
            return;
        }
        
        const currentSession = chatSessions['public']?.session;
        if (!currentSession) { notify("Public chat session not ready.", { type: 'error' }); setIsLoading(false); return; }
        const userMessage: PublicMessage = { id: generateId(), role: 'user', parts: [{ text: currentInput }], sender: { name: currentUser.name, pfp: currentUser.pfp, isOwner: currentUser.name === 'Fuad Ahmed' } };
        setPublicHistory(prev => [...prev, userMessage]);
        try { const response = await currentSession.sendMessage({ message: currentInput }); const botMessage: PublicMessage = { id: generateId(), role: 'model', parts: [{ text: response.text }], sender: { name: 'Fuad Ahmed' } }; setPublicHistory(prev => [...prev, botMessage]); } catch (error) { console.error("Error sending public message:", error); const errorMessage: PublicMessage = { id: generateId(), role: 'model', parts: [{ text: "Sorry, the public chat is having trouble." }], sender: { name: 'Fuad Ahmed' } }; setPublicHistory(prev => [...prev, errorMessage]); }
    }
    setIsLoading(false);
    inputRef.current?.focus();
  };

  const handleEnterPublicChat = () => {
    if (currentUser && !currentUser.isGuest && !currentUser.hasJoinedPublicChat) {
      const allUsers = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]') as UserProfile[];
      const userIndex = allUsers.findIndex(u => u.name === currentUser.name);
      if (userIndex !== -1) {
          allUsers[userIndex].hasJoinedPublicChat = true;
          localStorage.setItem('fuadBotAllUsers_v1', JSON.stringify(allUsers));
          setCurrentUser(prev => prev ? { ...prev, hasJoinedPublicChat: true } : null);
          
          const welcomeMessage: PublicMessage = { id: generateId(), role: 'model', parts: [{text: `${currentUser.name} has joined the chat! Welcome!`}], sender: { name: 'Fuad Ahmed'}, type: 'system' };
          setPublicHistory(prev => [...prev, welcomeMessage]);
      }
    }
    setChatMode('public');
  };

  const handlePanelLockClick = () => { if (isUnlocked) { lock(); notify("Exited Secret Mode.", { type: 'info' }); } else if (isPrankRevealed) { const prankMessage: Message = { id: generateId(), role: 'model', parts: [{ text: getPrankMessage(language) }] }; setCurrentPrivateHistory(prev => [...prev, prankMessage]); notify("You've been pranked!", { type: 'info' }); } else { unlock(); } };
  const handleToggleRecording = useCallback(() => { if (isRecording) { recognitionRef.current?.stop(); return; } const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SpeechRecognition) { notify("Voice recognition is not supported on this browser. Please use Chrome, Edge, or Safari.", { type: 'error' }); return; } const recognition = new SpeechRecognition(); recognitionRef.current = recognition; const languageMap: Record<Language, string> = { 'auto': 'en-US', 'en': 'en-US', 'hi': 'hi-IN', 'ur': 'ur-PK', 'bn': 'bn-BD' }; recognition.lang = languageMap[language]; recognition.continuous = true; recognition.interimResults = true; recognition.onstart = () => { setIsRecording(true); lastFinalTranscript.current = inputValue; notify("Voice recording started. Speak now...", { type: 'info', duration: 2000 }); }; recognition.onend = () => { setIsRecording(false); recognitionRef.current = null; }; recognition.onerror = (event) => { console.error('Speech recognition error:', event.error); if (event.error === 'not-allowed') { notify("Microphone access was denied. Please allow microphone access and try again.", { type: 'error' }); } else if (event.error === 'no-speech') { notify("No speech detected. Please try again.", { type: 'warning' }); } else { notify(`Voice error: ${event.error}`, { type: 'error' }); } setIsRecording(false); }; recognition.onresult = (event) => { let interimTranscript = ''; let finalTranscript = lastFinalTranscript.current; for (let i = event.resultIndex; i < event.results.length; ++i) { const transcript = event.results[i][0].transcript; if (event.results[i].isFinal) { finalTranscript += transcript; lastFinalTranscript.current = finalTranscript; } else { interimTranscript += transcript; } } setInputValue(finalTranscript + interimTranscript); }; recognition.start(); }, [isRecording, notify, language, inputValue]);
  const handleBotIconClick = () => { if (!currentUser && !isUnlocked) { requireLogin(); } else { setIsPanelOpen(!isPanelOpen); } };
  
  const handlePfpChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentUser || isGuest) return;
    if (currentUser.lastUpdated && Date.now() - currentUser.lastUpdated < SEVEN_DAYS_MS) {
        const daysLeft = Math.ceil((SEVEN_DAYS_MS - (Date.now() - currentUser.lastUpdated)) / (1000 * 60 * 60 * 24));
        notify(`You can change your profile again in ${daysLeft} day(s).`, { type: 'warning' });
        return;
    }

    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const base64 = e.target?.result as string;
            if (base64.length > 2 * 1024 * 1024) {
                notify('Image is too large (max 2MB).', { type: 'error' });
                return;
            }
            const updatedUser = { ...currentUser!, pfp: base64, lastUpdated: Date.now() };
            setCurrentUser(updatedUser);
            const allUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]');
            const userIndex = allUsers.findIndex(u => u.name === updatedUser.name);
            if(userIndex !== -1){
                allUsers[userIndex] = updatedUser;
                localStorage.setItem('fuadBotAllUsers_v1', JSON.stringify(allUsers));
            }
            notify('Profile picture updated!', { type: 'success' });
        };
        // FIX: Corrected typo from readDataURL to readAsDataURL.
        reader.readAsDataURL(file);
    } else if (file) {
        notify('Please select a valid image file.', { type: 'error' });
    }
  };

  const handleStartDm = (partnerName: string) => {
    if (isGuest) {
      notify("Please create a free account to send direct messages.", { type: 'warning' });
      return;
    }
    if (currentUser?.name === partnerName) {
        notify("You can't message yourself.", { type: "info" });
        return;
    }
    if (partnerName.startsWith('Guest-')) {
        notify("You cannot send direct messages to guest users.", { type: 'info' });
        return;
    }
    setActiveDmPartner(partnerName);
    setActiveTab('dms');
  };

  const handleProfileClick = (name: string) => {
    if (name === 'Fuad Ahmed') return;
     if (name.startsWith('Guest-')) {
        const guestProfile: UserProfile = {
            name: name,
            email: 'guest@fuad.bot',
            passwordHash: '',
            role: 'client',
            rating: { score: 0, count: 0 },
            selectedServices: [],
            socials: {},
            lastUpdated: Date.now(),
            joinedDate: Date.now(),
            isGuest: true,
            bio: 'This is a temporary guest account with limited access. Create a free account to get a full profile.'
        };
        setViewedProfile(guestProfile);
        return;
    }
    try { const allUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]'); const userToShow = allUsers.find(u => u.name === name); if (userToShow) { setViewedProfile(userToShow); } else if (currentUser && currentUser.name === name) { setViewedProfile(currentUser); } else { notify("Could not find this user's profile.", { type: 'error' }); } } catch (e) { console.error("Failed to parse user list:", e); notify("Could not load user profiles.", { type: 'error' }); }
  };
  
  const handleOpenNotifications = () => {
    setIsNotificationsOpen(true);
    if (!currentUser || !unreadCount) return;
    // Mark as read
    setAllNotifications(prev => {
      const userNotifs = (prev[currentUser.name] || []).map(n => ({...n, isRead: true}));
      return {...prev, [currentUser.name]: userNotifs};
    });
  };

  // --- Friend Request Logic ---
  const handleSendFriendRequest = (receiverName: string) => {
    if (!currentUser || isGuest) {
      notify("Please create an account to add friends.", { type: 'warning' });
      return;
    }
    if (currentUser.name === receiverName) return;

    setFriendships(prev => {
        const senderData = prev[currentUser.name] || { friends: [], pendingReceived: [], pendingSent: [] };
        const receiverData = prev[receiverName] || { friends: [], pendingReceived: [], pendingSent: [] };

        if (senderData.pendingSent.includes(receiverName) || senderData.friends.includes(receiverName)) {
            notify("You've already sent a request or are friends.", { type: 'info' });
            return prev;
        }

        senderData.pendingSent.push(receiverName);
        receiverData.pendingReceived.push(currentUser.name);

        return { ...prev, [currentUser.name]: senderData, [receiverName]: receiverData };
    });

    const newNotif: PersistentNotification = {
        id: generateId(),
        message: `${currentUser.name} sent you a friend request.`,
        timestamp: Date.now(),
        isRead: false,
        type: 'friend_request',
        from: currentUser.name,
    };
    setAllNotifications(prev => {
        const receiverNotifs = prev[receiverName] || [];
        return {...prev, [receiverName]: [...receiverNotifs, newNotif]};
    });
    notify(`Friend request sent to ${receiverName}.`, { type: 'success' });
    setViewedProfile(p => p ? {...p} : null); // Force re-render of profile view
  };
  
  const handleAcceptFriendRequest = (senderName: string, notificationId: string) => {
    if (!currentUser) return;
    setFriendships(prev => {
        const myData = { ...(prev[currentUser.name] || { friends: [], pendingReceived: [], pendingSent: [] }) };
        const senderData = { ...(prev[senderName] || { friends: [], pendingReceived: [], pendingSent: [] }) };

        myData.friends = [...new Set([...myData.friends, senderName])];
        myData.pendingReceived = myData.pendingReceived.filter(name => name !== senderName);
        
        senderData.friends = [...new Set([...senderData.friends, currentUser.name])];
        senderData.pendingSent = senderData.pendingSent.filter(name => name !== currentUser.name);

        return { ...prev, [currentUser.name]: myData, [senderName]: senderData };
    });

    // Remove old notification
    setAllNotifications(prev => ({
        ...prev,
        [currentUser.name]: (prev[currentUser.name] || []).filter(n => n.id !== notificationId)
    }));
    
    // Send acceptance notification
    const newNotif: PersistentNotification = { id: generateId(), message: `${currentUser.name} accepted your friend request.`, timestamp: Date.now(), isRead: false, type: 'friend_accept', from: currentUser.name };
    setAllNotifications(prev => ({ ...prev, [senderName]: [...(prev[senderName] || []), newNotif] }));
    
    notify(`You are now friends with ${senderName}.`, { type: 'success' });
  };

  const handleDeclineFriendRequest = (senderName: string, notificationId: string) => {
    if (!currentUser) return;
    setFriendships(prev => {
        const myData = { ...(prev[currentUser.name] || { friends: [], pendingReceived: [], pendingSent: [] }) };
        const senderData = { ...(prev[senderName] || { friends: [], pendingReceived: [], pendingSent: [] }) };

        myData.pendingReceived = myData.pendingReceived.filter(name => name !== senderName);
        senderData.pendingSent = senderData.pendingSent.filter(name => name !== currentUser.name);

        return { ...prev, [currentUser.name]: myData, [senderName]: senderData };
    });

     // Remove old notification
    setAllNotifications(prev => ({
        ...prev,
        [currentUser.name]: (prev[currentUser.name] || []).filter(n => n.id !== notificationId)
    }));
    
    notify(`You have declined the friend request from ${senderName}.`, { type: 'info' });
  };
  
  const handleChatScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setShowPinnedCard(e.currentTarget.scrollTop < 20);
  }, []);

  useEffect(() => {
    setShowPinnedCard(true);
  }, [chatMode]);

  useEffect(() => { const handleClickOutside = (event: MouseEvent) => { const target = event.target as Element; if (isModalOpen) return; if (isPanelOpen && panelRef.current && !panelRef.current.contains(target) && buttonRef.current && !buttonRef.current.contains(target)) setIsPanelOpen(false); if (isSettingsModalOpen && !target.closest('.settings-modal-container')) setIsSettingsModalOpen(false); if (isNotificationsOpen && !target.closest('.notifications-popover-container')) setIsNotificationsOpen(false); }; document.addEventListener('mousedown', handleClickOutside); return () => document.removeEventListener('mousedown', handleClickOutside); }, [isPanelOpen, isSettingsModalOpen, isNotificationsOpen, isModalOpen]);
  useEffect(() => { if (!isPanelOpen) { setIsSettingsModalOpen(false); setIsNotificationsOpen(false); if (recognitionRef.current) recognitionRef.current.stop(); } else { if (activeTab === 'chat' && (chatMode === 'private' || chatMode === 'public')) inputRef.current?.focus(); } }, [isPanelOpen, activeTab, chatMode]);

  const activeHistory = isUnlocked ? wifeHistory : (chatMode === 'public' ? publicHistory : currentPrivateHistory);
  const sizeClasses = { compact: 'max-w-xs h-[50vh] max-h-[400px]', default: 'max-w-sm h-[60vh] max-h-[500px]', expanded: 'max-w-md h-[70vh] max-h-[600px]' }[chatboxSize];
  const fontClass = { sm: 'text-xs', base: 'text-sm', lg: 'text-base' }[fontSize];
  const headerStatus = (() => { if (isUnlocked) return { text: 'Secret Mode 💞', color: 'text-pink-400' }; if (!currentUser) return { text: 'Logged Out', color: 'text-[var(--text-secondary)]' }; if (isInitializing) return { text: 'Connecting...', color: 'text-[var(--text-secondary)]' }; if (isBotOffline) return { text: 'Connection Error', color: 'text-red-400' }; return { text: 'Online', color: 'text-green-400' }; })();
  
  const UserDirectory: React.FC<{ onStartDm: (name: string) => void }> = ({ onStartDm }) => {
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const [filters, setFilters] = useState({ role: 'all', service: '', country: '' });
    
    useEffect(() => { const storedUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]'); setUsers(storedUsers); }, []);

    const { uniqueServices, uniqueCountries } = useMemo(() => {
        const services = new Set<string>();
        const countries = new Set<string>();
        users.forEach(user => {
            user.selectedServices.forEach(s => services.add(s));
            if (user.country) countries.add(user.country);
        });
        return {
            uniqueServices: [...services].sort(),
            uniqueCountries: [...countries].sort(),
        };
    }, [users]);
    
    const calculateAvgRating = (user: UserProfile) => user.rating.count > 0 ? user.rating.score / user.rating.count : 0;
    
    const topRatedUsers = useMemo(() => {
        const sortedUsers = [...users]
            .filter(u => u.rating.count > 0)
            .sort((a, b) => calculateAvgRating(b) - calculateAvgRating(a));
        
        const freelancers = sortedUsers.filter(u => u.role === 'freelancer').slice(0, 10);
        const clients = sortedUsers.filter(u => u.role === 'client').slice(0, 10);
        return { freelancers, clients };
    }, [users]);

    const filteredAndSortedUsers = useMemo(() => {
        return users
            .filter(user => {
                const roleMatch = filters.role === 'all' || user.role === filters.role;
                const serviceMatch = filters.service === '' || user.selectedServices.includes(filters.service);
                const countryMatch = filters.country === '' || user.country === filters.country;
                const searchMatch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) || user.email.toLowerCase().includes(searchTerm.toLowerCase());
                return roleMatch && serviceMatch && countryMatch && searchMatch;
            })
            .sort((a, b) => {
                const completionA = calculateProfileCompletion(a);
                const completionB = calculateProfileCompletion(b);
                const ratingA = calculateAvgRating(a);
                const ratingB = calculateAvgRating(b);

                if (completionB > 70 && completionA < 70) return -1;
                if (completionA > 70 && completionB < 70) return 1;
                
                if (ratingB > ratingA) return 1;
                if (ratingA > ratingB) return -1;
                
                if (completionB > completionA) return 1;
                if (completionA > completionB) return -1;

                return a.name.localeCompare(b.name);
            });
    }, [users, searchTerm, filters]);

    const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setFilters(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const TopRatedUserCard: React.FC<{ user: UserProfile }> = ({ user }) => {
        const avgRating = calculateAvgRating(user).toFixed(1);
        return (
            <motion.div className="flex-shrink-0 w-36 text-center p-3 bg-slate-800/50 rounded-lg border border-slate-700 space-y-2" whileHover={{y: -4}}>
                <button onClick={() => setViewedProfile(user)} className="w-full h-full flex flex-col items-center space-y-2">
                    <UserAvatar pfp={user.pfp} name={user.name} size="w-12 h-12 mx-auto" />
                    <div>
                        <p className="font-bold text-sm text-white truncate">{user.name}</p>
                        <div className="text-xs text-amber-400 font-bold flex items-center justify-center gap-1">
                            <i className="fa-solid fa-star text-xs"></i>
                            <span>{avgRating}</span>
                            <span className="text-slate-400">({user.rating.count})</span>
                        </div>
                    </div>
                </button>
            </motion.div>
        );
    };
    
    return ( <div className="p-3 flex flex-col h-full"><div className="relative mb-3 flex-shrink-0 flex items-center gap-2"><i className="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-[var(--input-placeholder)]"></i><input type="text" placeholder="Search users..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full bg-[var(--input-bg)] text-[var(--input-text)] placeholder-[var(--input-placeholder)] rounded-lg pl-9 pr-4 py-2 text-sm border-2 border-[var(--input-border)] focus:border-[var(--input-focus-border)] focus:ring-0 focus:outline-none" /><button onClick={() => setShowFilters(p => !p)} className="flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-lg bg-slate-700/50 hover:bg-[#E34234] text-slate-300 hover:text-white transition-colors"><i className="fa-solid fa-filter text-sm"></i></button></div>
    <AnimatePresence>
        {showFilters && (
            <motion.div initial={{opacity: 0, y: -10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: -10}} className="flex-shrink-0 grid grid-cols-1 md:grid-cols-3 gap-2 mb-3 bg-slate-800/50 p-2 rounded-lg">
                <select name="role" value={filters.role} onChange={handleFilterChange} className="w-full text-xs bg-[var(--input-bg)] text-[var(--input-text)] rounded-md px-2 py-1.5 border border-[var(--input-border)] focus:border-[var(--input-focus-border)] focus:ring-0 focus:outline-none"><option value="all">All Roles</option><option value="freelancer">Freelancers</option><option value="client">Clients</option></select>
                <select name="service" value={filters.service} onChange={handleFilterChange} className="w-full text-xs bg-[var(--input-bg)] text-[var(--input-text)] rounded-md px-2 py-1.5 border border-[var(--input-border)] focus:border-[var(--input-focus-border)] focus:ring-0 focus:outline-none"><option value="">All Skills</option>{uniqueServices.map(s => <option key={s} value={s}>{s}</option>)}</select>
                <select name="country" value={filters.country} onChange={handleFilterChange} className="w-full text-xs bg-[var(--input-bg)] text-[var(--input-text)] rounded-md px-2 py-1.5 border border-[var(--input-border)] focus:border-[var(--input-focus-border)] focus:ring-0 focus:outline-none"><option value="">All Countries</option>{uniqueCountries.map(c => <option key={c} value={c}>{c}</option>)}</select>
            </motion.div>
        )}
    </AnimatePresence>
    <div className="flex-grow overflow-y-auto space-y-4 pr-1">
        {topRatedUsers.freelancers.length > 0 && <div><h4 className="font-bold text-sm text-[var(--text-primary)] mb-2 px-1">Top Rated Freelancers</h4><div className="flex gap-2 overflow-x-auto pb-2 -ml-1 pl-1">{topRatedUsers.freelancers.map(user => <TopRatedUserCard key={user.name} user={user} />)}</div></div>}
        {topRatedUsers.clients.length > 0 && <div><h4 className="font-bold text-sm text-[var(--text-primary)] mb-2 px-1">Top Rated Clients</h4><div className="flex gap-2 overflow-x-auto pb-2 -ml-1 pl-1">{topRatedUsers.clients.map(user => <TopRatedUserCard key={user.name} user={user} />)}</div></div>}
        <div>
            <h4 className="font-bold text-sm text-[var(--text-primary)] mb-2 px-1">All Users</h4>
            <div className="space-y-2">
                {filteredAndSortedUsers.length > 0 ? filteredAndSortedUsers.map(user => ( <div key={user.name} className="w-full flex items-center justify-between gap-3 p-2 rounded-lg hover:bg-[var(--btn-bg)] transition-colors text-left"><button onClick={() => setViewedProfile(user)} className="flex items-center gap-3 flex-grow min-w-0"><UserAvatar pfp={user.pfp} name={user.name} size="w-10 h-10" /><div><p className="font-bold text-[var(--text-primary)] truncate">{user.name}</p><span className={`capitalize text-xs font-bold px-2 py-0.5 rounded-full ${user.role === 'client' ? 'bg-blue-500/20 text-blue-400' : 'bg-green-500/20 text-green-400'}`}>{user.role}</span></div></button><motion.button onClick={() => onStartDm(user.name)} disabled={isGuest} className="flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-full bg-slate-700/50 hover:bg-[#E34234] text-slate-300 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed" whileTap={isGuest ? {} : { scale: 0.9 }}><i className="fa-solid fa-paper-plane text-sm"></i></motion.button></div> )) : ( <div className="text-center pt-10 text-[var(--text-secondary)]"><i className="fa-solid fa-users-slash text-3xl mb-3"></i><p className="font-semibold">No users found.</p><p className="text-sm">Try adjusting your filters.</p></div> )}
            </div>
        </div>
    </div></div> );
  };
  
  const DmsListView: React.FC = () => {
    if (!currentUser) return null;
    const conversations = Object.keys(dms)
        .filter(key => key.includes(currentUser.name))
        .map(key => {
            const lastMessage = dms[key][dms[key].length - 1];
            const partnerName = key.split('__').find(name => name !== currentUser.name)!;
            return { partnerName, lastMessage };
        })
        .sort((a, b) => b.lastMessage.timestamp - a.lastMessage.timestamp);

    return ( <div className="p-3 flex flex-col h-full"><h3 className="text-lg font-bold text-[var(--text-primary)] px-2 pb-2">Direct Messages</h3><div className="flex-grow overflow-y-auto space-y-2 pr-1">{conversations.length > 0 ? conversations.map(({ partnerName, lastMessage }) => ( <motion.button key={partnerName} onClick={() => setActiveDmPartner(partnerName)} className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-[var(--btn-bg)] transition-colors text-left" whileTap={{ scale: 0.98 }}><UserAvatar name={partnerName} size="w-10 h-10" /><div><p className="font-bold text-[var(--text-primary)]">{partnerName}</p><p className="text-xs text-[var(--text-secondary)] truncate">{lastMessage.senderName === currentUser.name ? 'You: ' : ''}{lastMessage.text}</p></div></motion.button> )) : ( <div className="text-center pt-10 text-[var(--text-secondary)]"><i className="fa-solid fa-inbox text-3xl mb-3"></i><p className="font-semibold">No messages yet.</p><p className="text-sm">Start a conversation from the Search tab.</p></div> )}</div></div> );
  };

  const DmChatView: React.FC<{ partnerName: string }> = ({ partnerName }) => {
      if (!currentUser) return null;
      const conversationKey = getConversationKey(currentUser.name, partnerName);
      const messages = dms[conversationKey] || [];
      return ( <div className="h-full flex flex-col"><div className="flex-shrink-0 flex items-center gap-3 p-3 border-b border-[var(--header-border)]"><button onClick={() => setActiveDmPartner(null)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[var(--btn-bg)]"><i className="fa-solid fa-arrow-left text-sm text-[var(--text-secondary)]"></i></button><UserAvatar name={partnerName} size="w-8 h-8" /><p className="font-bold text-[var(--text-primary)]">{partnerName}</p></div><div ref={chatContainerRef} className="flex-grow p-3 space-y-3 overflow-y-auto">{messages.map(msg => { const isCurrentUserMsg = msg.senderName === currentUser.name; return ( <motion.div key={msg.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={`flex items-end gap-2 max-w-[85%] ${isCurrentUserMsg ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}><UserAvatar name={msg.senderName} size="w-6 h-6" /><div className={`rounded-2xl px-3 py-2 ${fontClass} shadow-sm ${isCurrentUserMsg ? 'bg-[#E34234] text-white rounded-br-none' : 'bg-[var(--message-model-bg)] text-[var(--message-model-text)] rounded-bl-none'}`}><p className="whitespace-pre-wrap break-words">{msg.text}</p></div></motion.div> )})}</div></div> );
  };
  
  const FriendsList: React.FC<{}> = () => {
    if (!currentUser) return null;
    const myFriendData = friendships[currentUser.name] || { friends: [], pendingReceived: [], pendingSent: [] };
    
    return (
        <div className="p-3 flex flex-col h-full">
            {myFriendData.pendingReceived.length > 0 && (
                <div className="flex-shrink-0 mb-4">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] px-2 pb-2">Pending Requests</h3>
                    <div className="space-y-2">
                        {myFriendData.pendingReceived.map(name => (
                            <div key={name} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-800/50">
                                <div className="flex items-center gap-3">
                                    <UserAvatar name={name} size="w-10 h-10" />
                                    <p className="font-bold text-[var(--text-primary)] text-sm">{name}</p>
                                </div>
                                <div className="flex gap-2">
                                    <motion.button onClick={() => handleAcceptFriendRequest(name, '')} className="w-8 h-8 flex items-center justify-center rounded-full bg-green-500/80 text-white" whileTap={{ scale: 0.9 }}><i className="fa-solid fa-check text-sm"></i></motion.button>
                                    <motion.button onClick={() => handleDeclineFriendRequest(name, '')} className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-600 text-white" whileTap={{ scale: 0.9 }}><i className="fa-solid fa-times text-sm"></i></motion.button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            <h3 className="text-lg font-bold text-[var(--text-primary)] px-2 pb-2">Friends ({myFriendData.friends.length})</h3>
            <div className="flex-grow overflow-y-auto space-y-2 pr-1">
                {myFriendData.friends.length > 0 ? myFriendData.friends.map(name => (
                    <motion.button key={name} onClick={() => handleStartDm(name)} className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-[var(--btn-bg)] transition-colors text-left" whileTap={{ scale: 0.98 }}>
                        <UserAvatar name={name} size="w-10 h-10" />
                        <p className="font-bold text-[var(--text-primary)]">{name}</p>
                    </motion.button>
                )) : (
                    <div className="text-center pt-10 text-[var(--text-secondary)]">
                        <i className="fa-solid fa-user-group text-3xl mb-3"></i>
                        <p className="font-semibold">No friends yet.</p>
                        <p className="text-sm">Find friends in the Search tab!</p>
                    </div>
                )}
            </div>
        </div>
    );
  };
  
  const SettingsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
    const backdropVariants: Variants = { hidden: { opacity: 0 }, visible: { opacity: 1 } };
    const modalVariants: Variants = { hidden: { opacity: 0, scale: 0.8, y: 50 }, visible: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.3 } }, exit: { opacity: 0, scale: 0.8, y: 50 } };
  
    return (
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="hidden"
            onClick={onClose}
          >
            <motion.div
              className="settings-modal-container relative w-full max-w-sm"
              variants={modalVariants}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[var(--input-bg)] rounded-lg border border-[var(--border-color)] shadow-lg">
                <div className="p-4 space-y-4">
                  {currentUser && !isUnlocked && (
                    <div className="mb-4 text-center">
                      <div className="relative inline-block">
                        <UserAvatar pfp={currentUser.pfp} name={currentUser.name} size="w-16 h-16" />
                        {!isGuest && (
                          <button onClick={() => pfpInputRef.current?.click()} className="absolute -bottom-1 -right-1 w-7 h-7 bg-slate-600 hover:bg-[#E34234] text-white rounded-full flex items-center justify-center border-2 border-[var(--input-bg)] transition-colors" aria-label="Change profile picture">
                            <i className="fa-solid fa-camera text-xs"></i>
                          </button>
                        )}
                        <input type="file" ref={pfpInputRef} onChange={handlePfpChange} accept="image/png, image/jpeg, image/webp" className="hidden" />
                      </div>
                      <p className="font-bold text-lg mt-2 text-[var(--text-primary)]">{currentUser.name}</p>
                      <p className="text-xs text-[var(--text-secondary)] -mt-1">{currentUser.isGuest ? 'Guest Mode' : currentUser.email}</p>
                      {!isGuest && <div className="mt-3 text-left">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-xs font-bold text-[var(--settings-label-text)]">Profile Completion</span>
                          <span className={`text-sm font-bold ${profileCompletion < MIN_PROFILE_COMPLETION ? 'text-yellow-400' : 'text-green-400'}`}>{profileCompletion}%</span>
                        </div>
                        <div className="w-full bg-slate-700 rounded-full h-1.5"><div className="bg-gradient-to-r from-green-400 to-emerald-500 h-1.5 rounded-full" style={{ width: `${profileCompletion}%` }}></div></div>
                        {profileCompletion < 100 && <p className="text-xs text-slate-500 mt-1">Complete your profile to get the best experience!</p>}
                      </div>}
                    </div>
                  )}
                  <div className="pt-3 border-t border-[var(--border-color)]">
                    <span className="text-sm font-medium text-[var(--settings-label-text)] mb-2 block">Transparency</span>
                    <div className="flex items-center gap-3">
                      <i className="fa-regular fa-circle text-xs text-[var(--text-secondary)]"></i>
                      <input type="range" min="0.4" max="1.0" step="0.05" value={transparency} onChange={e => setTransparency(parseFloat(e.target.value))} className="w-full h-2 rounded-lg appearance-none cursor-pointer custom-slider" aria-label="Chatbox transparency" />
                      <i className="fa-solid fa-circle text-xs text-[var(--text-secondary)]"></i>
                    </div>
                  </div>
                  <div className="flex items-center justify-between"><span className="text-sm font-medium text-[var(--settings-label-text)]">Theme</span><SettingsButtonGroup options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} selected={theme} onSelect={setTheme} /></div>
                  <div className="flex items-center justify-between"><span className="text-sm font-medium text-[var(--settings-label-text)]">Font Size</span><SettingsButtonGroup options={[{ value: 'sm', label: 'S' }, { value: 'base', label: 'M' }, { value: 'lg', label: 'L' }]} selected={fontSize} onSelect={setFontSize} /></div>
                  <div className="flex items-center justify-between"><span className="text-sm font-medium text-[var(--settings-label-text)]">Chatbox</span><SettingsButtonGroup options={[{ value: 'compact', label: 'S' }, { value: 'default', label: 'M' }, { value: 'expanded', label: 'L' }]} selected={chatboxSize} onSelect={setChatboxSize} /></div>
                  {currentUser && !isUnlocked && (<div className="pt-3 border-t border-[var(--border-color)]"><button onClick={logout} className="w-full text-center text-sm font-bold py-2 bg-[var(--btn-bg)] hover:bg-red-500 text-[var(--text-secondary)] hover:text-white rounded-md transition-colors">Logout</button></div>)}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  };

  const notificationsPopoverContent = (
    <div className="p-2">
      <h4 className="font-bold text-[var(--text-primary)] text-base p-2">Notifications</h4>
      {currentUserNotifications.length > 0 ? (
        <ul className="space-y-1 max-h-64 overflow-y-auto">
          {[...currentUserNotifications].reverse().map(notif => (
            <li key={notif.id} className="p-2 rounded-md hover:bg-[var(--btn-bg)] text-sm">
                <p className="text-[var(--text-primary)]">{notif.message}</p>
                <p className="text-xs text-[var(--text-secondary)]">{new Date(notif.timestamp).toLocaleString()}</p>
                {notif.type === 'friend_request' && notif.from && (
                    <div className="flex gap-2 mt-2">
                        <motion.button onClick={() => handleAcceptFriendRequest(notif.from!, notif.id)} className="text-xs font-bold bg-green-500 text-white px-3 py-1 rounded-md hover:bg-green-600" whileTap={{ scale: 0.95 }}>Accept</motion.button>
                        <motion.button onClick={() => handleDeclineFriendRequest(notif.from!, notif.id)} className="text-xs font-bold bg-slate-600 text-white px-3 py-1 rounded-md hover:bg-slate-700" whileTap={{ scale: 0.95 }}>Decline</motion.button>
                    </div>
                )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--text-secondary)] text-center p-4">No new notifications.</p>
      )}
    </div>
  );
  
  const ChatHeader = () => (
    <div className="flex-shrink-0 flex items-center justify-between p-3 border-b border-[var(--header-border)]">
      <div className="flex items-center gap-2">
        {(chatMode !== 'selection' && activeTab==='chat' && !viewedProfile) && <motion.button onClick={() => setChatMode('selection')} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[var(--btn-bg)]" whileTap={{scale: 0.9}}><i className="fa-solid fa-arrow-left text-sm text-[var(--text-secondary)]"></i></motion.button>}
        <button onClick={() => setIsProfileModalOpen(true)} className="flex items-center gap-2 group rounded-md p-1"><BotAvatar size="w-8 h-8" /><div className="text-left"><p id="fuadbot-title" className="font-bold text-[var(--text-primary)] text-base leading-tight group-hover:text-[var(--profile-name-hover)] transition-colors">Fuad Ahmed</p><p className={`text-xs leading-tight ${headerStatus.color}`}>{headerStatus.text}</p></div></button>
      </div>
      <div className="flex items-center gap-1.5">
          <div className="relative"><motion.button onClick={handleOpenNotifications} className="w-8 h-8 bg-[var(--btn-bg)] rounded-full flex items-center justify-center text-[var(--btn-text)] hover:bg-[var(--btn-bg-hover)] transition-all" aria-label="Notifications" aria-expanded={isNotificationsOpen} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}><i className="fa-solid fa-bell text-sm"></i> {unreadCount > 0 && <motion.span initial={{scale:0}} animate={{scale:1}} className="absolute -top-1 -right-1 block h-4 w-4 rounded-full bg-red-500 text-white text-[10px] font-bold ring-2 ring-[var(--input-bg)]">{unreadCount}</motion.span>}</motion.button></div>
          <motion.button onClick={handlePanelLockClick} className="w-8 h-8 bg-[var(--btn-bg)] rounded-full flex items-center justify-center text-[var(--btn-text)] hover:bg-[var(--btn-bg-hover)] transition-all" aria-label={isUnlocked ? 'Exit Secret Mode' : 'Enter Private Mode'} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}><i className={`fa-solid ${isUnlocked ? 'fa-lock-open' : 'fa-lock'} text-sm`}></i></motion.button>
          <div className="relative"><motion.button onClick={() => setIsSettingsModalOpen(p => !p)} className="w-8 h-8 bg-[var(--btn-bg)] rounded-full flex items-center justify-center text-[var(--btn-text)] hover:bg-[var(--btn-bg-hover)] transition-all" aria-label="Profile & Settings" aria-expanded={isSettingsModalOpen} whileHover={{ scale: 1.1, rotate: 60 }} whileTap={{ scale: 0.9 }}><i className={`fa-solid fa-user-gear text-sm`}></i></motion.button></div>
          <motion.button onClick={() => setIsPanelOpen(false)} className="w-8 h-8 bg-[var(--btn-bg)] rounded-full flex items-center justify-center text-[var(--btn-text)] hover:bg-[var(--btn-bg-hover)] transition-all" aria-label="Close Chat" whileHover={{ scale: 1.1, rotate: 90 }} whileTap={{ scale: 0.9 }}><i className="fa-solid fa-times text-base"></i></motion.button>
      </div>
    </div>
  );

  const PublicProfileViewer: React.FC<{ user: UserProfile; onClose: () => void; }> = ({ user, onClose }) => {
    const [userRatings, setUserRatings] = usePersistentState<{[key: string]: number}>('fuadBotUserRatings_v1', {});
    
    const handleRateUser = (ratedUserName: string, newRating: number) => {
        if (!currentUser || currentUser.name === ratedUserName) {
            notify("You cannot rate yourself.", { type: 'warning' });
            return;
        }
        const ratingKey = `${currentUser.name}_${ratedUserName}`;
        const previousRating = userRatings[ratingKey];

        const allUsers: UserProfile[] = JSON.parse(localStorage.getItem('fuadBotAllUsers_v1') || '[]');
        const userToUpdateIndex = allUsers.findIndex(u => u.name === ratedUserName);
        if (userToUpdateIndex === -1) return;

        let userToUpdate = allUsers[userToUpdateIndex];
        let newTotalScore = userToUpdate.rating.score;
        let newTotalCount = userToUpdate.rating.count;

        if (previousRating) { // User is changing their rating
            newTotalScore = newTotalScore - previousRating + newRating;
        } else { // New rating
            newTotalScore = newTotalScore + newRating;
            newTotalCount = newTotalCount + 1;
        }

        userToUpdate.rating = { score: newTotalScore, count: newTotalCount };
        allUsers[userToUpdateIndex] = userToUpdate;
        
        localStorage.setItem('fuadBotAllUsers_v1', JSON.stringify(allUsers));
        setUserRatings(prev => ({ ...prev, [ratingKey]: newRating }));
        setViewedProfile(userToUpdate); // Refresh view with new rating
        notify(`You rated ${ratedUserName} ${newRating} stars!`, { type: 'success' });

        const newNotif: PersistentNotification = { id: generateId(), message: `${currentUser.name} rated you ${newRating} stars!`, timestamp: Date.now(), isRead: false, type: 'rating', from: currentUser.name };
        setAllNotifications(prev => {
          const partnerNotifs = prev[ratedUserName] || [];
          return {...prev, [ratedUserName]: [...partnerNotifs, newNotif]};
        });
    };

    const StarRating: React.FC<{ forUser: UserProfile }> = ({ forUser }) => {
        if (!currentUser || !forUser || currentUser.name === forUser.name) return null;

        if (forUser.isGuest) {
            return (
                <div className="mt-4 border-t border-[var(--border-color)] pt-4">
                    <p className="text-sm text-slate-500 text-center">
                        <i className="fa-solid fa-star-half-stroke mr-1.5"></i>
                        Guest users cannot be rated.
                    </p>
                </div>
            );
        }

        const conversationKey = getConversationKey(currentUser.name, forUser.name);
        const isEligibleToRate = ratingEligibility[conversationKey];
        const ratingKey = `${currentUser.name}_${forUser.name}`;
        const myRating = userRatings[ratingKey] || 0;
        const [hoverRating, setHoverRating] = useState(0);

        const handleRatingClick = (starValue: number) => {
            if (isEligibleToRate) {
                handleRateUser(forUser.name, starValue);
            } else {
                notify(`You need to chat with ${forUser.name} for at least 10 minutes before you can rate them.`, { type: 'info', duration: 6000 });
            }
        };

        return (
            <div className="mt-4 border-t border-[var(--border-color)] pt-4">
                <h4 className="font-bold text-sm text-[var(--text-primary)] mb-2">
                    {myRating > 0 ? 'Your Rating:' : 'Rate This User:'}
                </h4>
                <div className="star-rating flex items-center justify-center text-3xl" onMouseLeave={() => setHoverRating(0)}>
                    {[1, 2, 3, 4, 5].map(star => (
                        <span key={star} className={`star ${(hoverRating || myRating) >= star ? 'selected' : ''}`}
                              onMouseEnter={() => setHoverRating(star)}
                              onClick={() => handleRatingClick(star)}>
                            <i className="fa-solid fa-star"></i>
                        </span>
                    ))}
                </div>
                 {!isEligibleToRate && (
                    <p className="text-xs text-slate-500 mt-2">
                        <i className="fa-solid fa-comments mr-1.5"></i>
                        Chat for 10+ minutes to unlock rating.
                    </p>
                )}
            </div>
        );
    };
    
    const socialIcons: {[key: string]: string} = { facebook: 'fa-brands fa-facebook-f', instagram: 'fa-brands fa-instagram', youtube: 'fa-brands fa-youtube', tiktok: 'fa-brands fa-tiktok' }

    const avgRating = user && user.rating.count > 0 ? (user.rating.score / user.rating.count) : 0;
    const ratingPercentage = Math.round((avgRating / 5) * 100);
    const joinedDate = user?.joinedDate ? new Date(user.joinedDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : null;
    const hasSocials = user && user.socials && Object.values(user.socials).some(link => !!link);
    const hasServices = user && user.selectedServices && user.selectedServices.length > 0;

    const backdropVariants: Variants = {
      hidden: { opacity: 0 },
      visible: { opacity: 1 },
    };

    const modalVariants: Variants = {
      hidden: { opacity: 0, scale: 0.8, y: 50 },
      // FIX: Used `as const` on the transition type `spring` to ensure it is inferred as a literal type,
      // which satisfies the strict `AnimationGeneratorType` expected by Framer Motion's `Variants`.
      visible: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring' as const, stiffness: 300, damping: 25, delay: 0.1 } },
      exit: { opacity: 0, scale: 0.8, y: 50, transition: { duration: 0.2 } },
    };
    
    const getFriendshipStatus = useCallback(() => {
        if (!currentUser || !user || !friendships) return 'not_friends';
        const myData = friendships[currentUser.name];
        if (!myData) return 'not_friends';
        if (myData.friends.includes(user.name)) return 'friends';
        if (myData.pendingSent.includes(user.name)) return 'request_sent';
        if (myData.pendingReceived.includes(user.name)) return 'request_received';
        return 'not_friends';
    }, [currentUser, user, friendships]);

    const friendshipStatus = getFriendshipStatus();
    
    const FriendActionButton = () => {
        if (!currentUser || currentUser.isGuest || currentUser.name === user.name) return null;
        
        switch (friendshipStatus) {
            case 'friends':
                return <button className="mt-4 w-full text-center text-sm font-bold py-2 bg-green-500/20 text-green-400 rounded-md" disabled><i className="fa-solid fa-check mr-2"></i>Friends</button>;
            case 'request_sent':
                return <button className="mt-4 w-full text-center text-sm font-bold py-2 bg-slate-700 text-slate-400 rounded-md" disabled>Request Sent</button>;
            case 'request_received':
                return <motion.button onClick={() => { setIsNotificationsOpen(true); onClose(); }} className="mt-4 w-full text-center text-sm font-bold py-2 bg-amber-500/80 text-white rounded-md" whileTap={{scale: 0.95}}>Respond to Request</motion.button>;
            default:
                return <motion.button onClick={() => handleSendFriendRequest(user.name)} className="mt-4 w-full text-center text-sm font-bold py-2 bg-[var(--btn-bg)] hover:bg-[#E34234] text-[var(--btn-text)] hover:text-white rounded-md transition-colors" whileTap={{scale: 0.95}}><i className="fa-solid fa-user-plus mr-2"></i>Add Friend</motion.button>;
        }
    };

    return (
        <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="hidden"
            onClick={onClose}
            aria-modal="true"
            role="dialog"
            aria-labelledby={`profile-title-${user.name.replace(/\s+/g, '-')}`}
        >
            <motion.div
                className="relative w-full max-w-md bg-slate-950/90 border border-slate-800 rounded-2xl shadow-2xl shadow-[#E34234]/20 flex flex-col"
                variants={modalVariants}
                onClick={(e) => e.stopPropagation()}
            >
                <motion.button
                    onClick={onClose}
                    className="absolute top-2 right-2 text-slate-500 hover:text-white w-8 h-8 rounded-full flex items-center justify-center transition-colors z-20"
                    aria-label="Close profile"
                    whileHover={{ scale: 1.1, rotate: 90 }}
                    whileTap={{ scale: 0.9 }}
                >
                    <i className="fa-solid fa-times"></i>
                </motion.button>
                
                <div className="flex-grow overflow-y-auto p-4 sm:p-6 text-center max-h-[80vh]">
                    <UserAvatar pfp={user.pfp} name={user.name} size="w-20 h-20 mx-auto mb-3" />
                    <h3 id={`profile-title-${user.name.replace(/\s+/g, '-')}`} className="text-xl font-bold text-white">{user.name}</h3>
                    <p className="text-sm text-slate-400">{user.email}</p>
                    <div className="mt-3 flex flex-col items-center justify-center gap-2">
                        <div className="flex items-center gap-4 flex-wrap justify-center">
                            <span className={`capitalize text-xs font-bold px-3 py-1 rounded-full ${user.role === 'client' ? 'bg-blue-500/20 text-blue-400' : 'bg-green-500/20 text-green-400'}`}>{user.role}</span>
                            {user.country && (<div className="flex items-center gap-1.5 text-slate-400"><i className="fa-solid fa-location-dot text-xs"></i><span className="text-xs">{user.country}</span></div>)}
                            {joinedDate && ( <div className="flex items-center gap-1.5 text-slate-400"> <i className="fa-solid fa-clock text-xs"></i> <span className="text-xs">Joined {joinedDate}</span> </div> )}
                        </div>
                        <div className="w-full mt-2">
                            <div className="flex items-center gap-2">
                                <div className="w-full bg-slate-700 rounded-full h-2"><div className="bg-gradient-to-r from-green-400 to-emerald-500 h-2 rounded-full" style={{ width: `${ratingPercentage}%` }}></div></div>
                                <span className="font-bold text-white text-sm">{ratingPercentage}%</span>
                            </div>
                            <p className="text-xs text-slate-500 text-right mt-1">Positive Rating ({user.rating.count} reviews)</p>
                        </div>
                    </div>
                    {user.bio && ( <div className="mt-4 border-t border-[var(--border-color)] pt-4 text-left"> <h4 className="font-bold text-sm text-[var(--text-primary)] mb-1">About</h4> <p className="text-xs text-slate-400 max-h-24 overflow-y-auto">{user.bio}</p> </div> )}
                    {hasServices && ( <div className="mt-4 border-t border-[var(--border-color)] pt-4 text-left"> <h4 className="font-bold text-sm text-[var(--text-primary)] mb-2">{user.role === 'client' ? 'Interested In' : 'Skills'}</h4><div className="flex flex-wrap gap-2">{user.selectedServices.map(service => (<span key={service} className="font-medium bg-slate-700/50 text-slate-300 py-1 px-2.5 rounded-md text-xs">{service}</span>))}</div></div> )}
                    {hasSocials && ( <div className="mt-4 border-t border-[var(--border-color)] pt-4 flex justify-center gap-4"> {Object.entries(user.socials).map(([key, link]) => link && ( <a key={key} href={link} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-[#E34234] text-xl transition-colors"><i className={socialIcons[key]}></i></a> ))} </div> )}
                    <FriendActionButton />
                    <motion.button onClick={() => { handleStartDm(user.name); onClose(); }} className="mt-2 w-full text-center text-sm font-bold py-2 bg-[var(--btn-bg)] hover:bg-[#E34234] text-[var(--btn-text)] hover:text-white rounded-md transition-colors" whileTap={{scale: 0.95}}>Message</motion.button>
                    <StarRating forUser={user} />
                </div>
            </motion.div>
        </motion.div>
    );
  };

  return ( <> <AnimatePresence> {isVisible && ( <> <motion.div className="fixed bottom-20 md:bottom-5 right-4 md:right-5 z-[55]" initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={{ type: 'spring', stiffness: 400, damping: 25 }}>
        {!isPanelOpen && !currentUser && (
            <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.5 }}
                className="absolute bottom-full right-1/2 translate-x-1/2 mb-3 w-64"
            >
                <ChatHologramPreview />
            </motion.div>
        )}
      <motion.button ref={buttonRef} className="w-14 h-14 bg-slate-800/60 backdrop-blur-lg rounded-full border border-slate-700 shadow-xl flex items-center justify-center" onClick={handleBotIconClick} aria-label="Toggle FuadBot" aria-expanded={isPanelOpen} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}><BotAvatar size="w-10 h-10" /><AnimatePresence>{isPanelOpen && <motion.span className="absolute top-0 right-0 block h-3.5 w-3.5 rounded-full bg-green-500 ring-2 ring-slate-800" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} />}</AnimatePresence></motion.button></motion.div> 
      {isPanelOpen && ( <motion.div ref={panelRef} role="dialog" aria-labelledby="fuadbot-title" className={`fixed bottom-[140px] md:bottom-[85px] right-4 md:right-5 z-[60] w-[calc(100%-32px)] ${sizeClasses}`} initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.95 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
        <div className="fuad-bot-container relative backdrop-blur-xl border rounded-xl shadow-2xl flex flex-col h-full overflow-hidden" data-theme={theme} style={{ backgroundColor: theme === 'dark' ? `rgba(15, 23, 42, ${transparency})` : `rgba(241, 245, 249, ${transparency})`, borderColor: 'var(--border-color)' }}>
            <ChatHeader />
            <div className="flex-grow flex flex-col h-full overflow-hidden">
                <div role="tablist" aria-label="Bot panel tabs" className="flex-shrink-0 flex items-center border-b border-[var(--header-border)] p-1 gap-1">
                {(['chat', 'friends', 'dms', 'search'] as ActiveTab[]).map(tab => ( <button key={tab} role="tab" aria-selected={activeTab === tab} onClick={() => { setActiveTab(tab); setActiveDmPartner(null); }} className={`w-full relative text-sm font-bold py-1.5 rounded-md transition-colors ${activeTab === tab ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--btn-bg)]'}`}><span className="capitalize relative z-10">{tab}</span>{activeTab === tab && <motion.div layoutId="activeTab" className="absolute inset-0 bg-[var(--btn-bg)] rounded-md" transition={{type: 'spring', stiffness: 300, damping: 25}} />}</button>))}
                </div>
                <div className="flex-grow overflow-hidden relative">
                <AnimatePresence mode="wait">
                    <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }} className="h-full w-full absolute inset-0">
                        {activeTab === 'chat' && (
                            <AnimatePresence mode="wait">
                                <motion.div key={chatMode} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
                                {isInitializing ? (
                                    <InitializingLoader />
                                ) : isBotOffline ? (
                                    <OfflineState />
                                ) : chatMode === 'selection' ? (
                                    <ChatSelection onSelect={mode => { if (mode === 'public') handleEnterPublicChat(); else setChatMode('private'); }} />
                                ) : (
                                    <div className="flex flex-col h-full">
                                        <AnimatePresence>
                                        {chatMode === 'public' && showPinnedCard && (
                                            <motion.div
                                                initial={{ opacity: 1, y: 0, height: 'auto' }}
                                                exit={{ opacity: 0, y: -20, height: 0 }}
                                                transition={{ duration: 0.3 }}
                                            >
                                                <PinnedServicesCard />
                                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                        <div ref={chatContainerRef} onScroll={handleChatScroll} className={`flex-grow p-3 space-y-3 overflow-y-auto ${fontClass}`}>
                                            <AnimatePresence>
                                                {activeHistory.map((msg, index) => {
                                                    const isUser = msg.role === 'user';
                                                    if (chatMode === 'public' && 'type' in msg && msg.type === 'system') {
                                                        return <motion.div key={msg.id} initial={{opacity:0, y:5}} animate={{opacity:1, y:0}} className="text-center text-xs text-slate-500 italic py-1">{msg.parts[0].text}</motion.div>
                                                    }
                                                    // FIX: Ensured the sender object has a consistent shape to prevent type errors.
                                                    const sender = 'sender' in msg ? msg.sender : (isUser && currentUser ? { name: currentUser.name, pfp: currentUser.pfp, isOwner: currentUser.name === 'Fuad Ahmed' } : { name: 'Fuad Ahmed', pfp: undefined, isOwner: true });
                                                    const isOwner = sender.isOwner || sender.name === 'Fuad Ahmed';
                                                    return (
                                                        <motion.div key={msg.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={`flex items-start gap-2 max-w-[85%] ${isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}>
                                                            <button onClick={() => handleProfileClick(sender.name)} className="flex-shrink-0 mt-1" disabled={sender.name==='Fuad Ahmed'}>
                                                                {isUser ? <UserAvatar name={sender.name} pfp={sender.pfp} /> : <BotAvatar size="w-6 h-6" />}
                                                            </button>
                                                            <div className={`rounded-2xl px-3 py-2 shadow-sm ${isUser ? 'bg-[#E34234] text-white rounded-br-none' : 'bg-[var(--message-model-bg)] text-[var(--message-model-text)] rounded-bl-none'}`}>
                                                                {(chatMode === 'public' && !isUser && !isOwner) && (<button onClick={() => handleProfileClick(sender.name)} className={`font-bold text-xs mb-0.5 text-[var(--message-model-sender)]`}>{sender.name}</button>)}
                                                                {(chatMode === 'public' && isOwner) && (<p className={`font-bold text-xs mb-0.5 text-[#E34234]`}>{sender.name}</p>)}
                                                                <p className="whitespace-pre-wrap break-words">{msg.parts[0].text}</p>
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </AnimatePresence>
                                            {isLoading && <TypingIndicator />}
                                        </div>
                                    </div>
                                )}
                                </motion.div>
                            </AnimatePresence>
                        )}
                        {activeTab === 'dms' && (
                            activeDmPartner ? <DmChatView partnerName={activeDmPartner} /> : <DmsListView />
                        )}
                        {activeTab === 'search' && <UserDirectory onStartDm={handleStartDm} />}
                        {activeTab === 'friends' && <FriendsList />}
                    </motion.div>
                </AnimatePresence>
                </div>
                {((activeTab === 'chat' && chatMode !== 'selection' && !isInitializing && !isBotOffline) || (activeTab === 'dms' && activeDmPartner)) && (
                    <form onSubmit={handleSendMessage} className="flex-shrink-0 p-3 border-t border-[var(--header-border)]">
                        {timeoutSecondsLeft > 0 && <div className="text-center text-xs text-red-400 mb-2">You are timed out for {timeoutSecondsLeft} seconds.</div>}
                        <div className="relative flex items-center">
                            <input
                                ref={inputRef}
                                type="text"
                                value={inputValue}
                                onChange={e => setInputValue(e.target.value)}
                                placeholder={isRecording ? 'Listening...' : (timeoutSecondsLeft > 0 ? "You can't send messages" : "Type a message...")}
                                className="w-full bg-[var(--input-bg)] text-[var(--input-text)] placeholder-[var(--input-placeholder)] rounded-lg pl-4 pr-20 py-2.5 text-sm border-2 border-[var(--input-border)] focus:border-[var(--input-focus-border)] focus:ring-0 focus:outline-none"
                                disabled={isLoading || timeoutSecondsLeft > 0}
                            />
                            <div className="absolute right-2 flex items-center gap-1">
                                <motion.button type="button" onClick={handleToggleRecording} className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors ${isRecording ? 'bg-red-500 text-white' : 'text-slate-400 hover:bg-[var(--btn-bg-hover)]'}`} whileTap={{ scale: 0.9 }}>
                                    <i className={`fa-solid fa-microphone text-sm ${isRecording ? 'animate-pulse' : ''}`}></i>
                                </motion.button>
                                <motion.button type="submit" disabled={!inputValue.trim() || isLoading || timeoutSecondsLeft > 0} className="w-8 h-8 flex items-center justify-center rounded-full bg-[#E34234] text-white disabled:bg-slate-600" whileTap={(!inputValue.trim() || isLoading || timeoutSecondsLeft > 0) ? {} : { scale: 0.9 }}>
                                    {isLoading ? <i className="fa-solid fa-spinner animate-spin text-sm"></i> : <i className="fa-solid fa-paper-plane text-sm"></i>}
                                </motion.button>
                            </div>
                        </div>
                    </form>
                )}
            </div>
        </div>
      </motion.div>)}
      </> )} </AnimatePresence>
      <SettingsModal isOpen={isSettingsModalOpen} onClose={() => setIsSettingsModalOpen(false)} />
      <ProfileModal isOpen={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
      <AnimatePresence>
        {viewedProfile && <PublicProfileViewer user={viewedProfile} onClose={() => setViewedProfile(null)} />}
      </AnimatePresence>
      <AnimatePresence>
          {isNotificationsOpen && (
              <motion.div
                  className="notifications-popover-container fixed bottom-[140px] md:bottom-[85px] right-4 md:right-5 z-[65] w-72"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
              >
                  <div className="bg-[var(--input-bg)] rounded-lg border border-[var(--border-color)] shadow-lg">
                      {notificationsPopoverContent}
                  </div>
              </motion.div>
          )}
      </AnimatePresence>
    </> );
};

export default FuadBot;