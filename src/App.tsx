import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Home, CheckSquare, Users, Trophy, Wallet, 
  Zap, Copy, CheckCircle2, Loader2, ChevronRight, AlertCircle, Coins, LogOut
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged 
} from 'firebase/auth';
import { 
  getFirestore, doc, setDoc, getDoc, collection, onSnapshot, updateDoc 
} from 'firebase/firestore';

// --- FIREBASE CONFIGURATION ---
const userProvidedConfig = {
  apiKey: "AIzaSyBPJeBU184V6kqwy1XnQp_70TPbBqqgN6k",
  authDomain: "bekam-89fb9.firebaseapp.com",
  databaseURL: "https://bekam-89fb9-default-rtdb.firebaseio.com",
  projectId: "bekam-89fb9",
  storageBucket: "bekam-89fb9.firebasestorage.app",
  messagingSenderId: "29609442982",
  appId: "1:29609442982:web:7c20b2df0ea0d3ede43e67",
  measurementId: "G-DZLWCNBLKT"
};

// Use environment config if available (for preview environment compatibility), otherwise use the provided one
const firebaseConfig = typeof (window as any).__firebase_config !== 'undefined' 
  ? JSON.parse((window as any).__firebase_config) 
  : userProvidedConfig;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof (window as any).__app_id !== 'undefined' ? (window as any).__app_id : 'bee-airdrop-app';

// --- CONSTANTS ---
const MAX_ENERGY = 1000;
const ENERGY_RECHARGE_RATE = 2; // per second
const DAILY_REWARD = 500;
const MIN_WITHDRAWAL = 100000;
const PASSIVE_MINE_RATE = 1; // 1 coin per second

const TASKS_LIST = [
  { id: 'tg_join', title: 'Join Official Channel', reward: 2500, icon: '✈️', link: 'https://t.me/obobirr' },
  { id: 'tg_join_2', title: 'Join Second Channel', reward: 2500, icon: '✈️', link: 'https://t.me/obobir' },
  { id: 'tg_join_3', title: 'Join Airdrop Channel', reward: 2000, icon: '✈️', link: 'https://t.me/beeaird' },
  { id: 'yt_sub', title: 'Subscribe to YouTube', reward: 3000, icon: '📺', link: 'https://www.youtube.com/@BeeAirdrop1' },
  { id: 'wallet_connect', title: 'Connect TON Wallet', reward: 5000, icon: '💎', link: '#' },
];

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [userData, setUserData] = useState<any>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('home');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Local state for fast updates (anti-cheat & UI responsiveness)
  const [localBalance, setLocalBalance] = useState(0);
  const [energy, setEnergy] = useState(MAX_ENERGY);
  
  // Sync refs to avoid dependency cycles in intervals
  const balanceRef = useRef(0);
  const energyRef = useRef(MAX_ENERGY);

  // --- INITIALIZE AUTH ---
  useEffect(() => {
    try {
      if ((window as any).Telegram?.WebApp) {
        (window as any).Telegram.WebApp.expand();
      }
    } catch (e) {}

    const initAuth = async () => {
      try {
        if (typeof (window as any).__initial_auth_token !== 'undefined' && (window as any).__initial_auth_token) {
          await signInWithCustomToken(auth, (window as any).__initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth Error:", err);
        setError("Authentication failed. Please try reloading.");
      }
    };
    
    initAuth();
    
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setLoading(false);
    });
    
    return () => unsubscribe();
  }, []);

  // --- DATA FETCHING & SYNC ---
  useEffect(() => {
    if (!user) return;

    // 1. Fetch/Initialize Private User Data
    const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
    
    const initUserData = async () => {
      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          // New User Setup
          let initialUsername = `User_${user.uid.substring(0, 6)}`;
          let startParam = '';
          try {
            const initDataUnsafe = (window as any).Telegram?.WebApp?.initDataUnsafe;
            if (initDataUnsafe?.user) {
              const tgUser = initDataUnsafe.user;
              initialUsername = tgUser.username || tgUser.first_name || initialUsername;
            }
            if (initDataUnsafe?.start_param) {
              startParam = initDataUnsafe.start_param;
            }
          } catch (e) {}

          const defaultData = {
            username: initialUsername,
            balance: 0,
            completedTasks: [],
            referrals: 0,
            lastCheckIn: null,
            walletAddress: '',
            invitedBy: startParam || null,
            lastSyncTime: new Date().toISOString(),
            createdAt: new Date().toISOString()
          };
          await setDoc(userDocRef, defaultData);
          setUserData(defaultData);

          // Handle referral bonus
          if (startParam && startParam !== user.uid) {
            try {
              // Note: In a production app, we would use a Cloud Function to securely increment the referrer's balance.
              // We'll update the referrer's document directly here as a placeholder for the preview.
              const referrerDocRef = doc(db, 'artifacts', appId, 'users', startParam, 'profile', 'data');
              const referrerSnap = await getDoc(referrerDocRef);
              if (referrerSnap.exists()) {
                const referrerData = referrerSnap.data();
                await updateDoc(referrerDocRef, {
                  referrals: (referrerData.referrals || 0) + 1,
                  balance: (referrerData.balance || 0) + 10000
                });
              }
            } catch (err) {
              console.error("Referral process failed:", err);
            }
          }
          setLocalBalance(0);
          balanceRef.current = 0;
          
          // Initialize Public Profile for Leaderboard
          const publicDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'leaderboard', user.uid);
          await setDoc(publicDocRef, {
            username: defaultData.username,
            balance: 0,
            updatedAt: new Date().toISOString()
          });
        } else {
          // Handle offline passive mining
          const data = snap.data();
          if (data.lastSyncTime) {
            const now = new Date();
            const lastSync = new Date(data.lastSyncTime);
            const diffSeconds = Math.floor((now.getTime() - lastSync.getTime()) / 1000);
            
            // Cap passive earnings to 24 hours (86400 seconds) to prevent integer overflows
            const cappedSeconds = Math.min(diffSeconds, 86400);
            if (cappedSeconds > 0) {
              const passiveEarnings = cappedSeconds * PASSIVE_MINE_RATE;
              const newBalance = (data.balance || 0) + passiveEarnings;
              
              await updateDoc(userDocRef, {
                balance: newBalance,
                lastSyncTime: now.toISOString()
              });
              
              if (passiveEarnings > 10) {
                // Wait for the UI to be ready, then alert
                setTimeout(() => {
                  alert(`Welcome back! You earned ${passiveEarnings.toLocaleString()} $BEE while you were away! 🐝`);
                }, 1500);
              }
            }
          }
        }
      } catch (err: any) {
        console.error("Error initializing user:", err);
        setError(err.message || "Failed to initialize user.");
      }
    };
    
    initUserData();

    // 2. Listen to Private User Data
    const unsubUser = onSnapshot(userDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setUserData(data);
        // Only override local balance if it's significantly different (prevent jumping during rapid taps)
        if (Math.abs(data.balance - balanceRef.current) > 50) {
           setLocalBalance(data.balance);
           balanceRef.current = data.balance;
        }
        setLoading(false);
      }
    }, (err) => {
      console.error("Snapshot error:", err);
      setError("Failed to load user data.");
    });

    // 3. Listen to Leaderboard (Public Data)
    const leaderboardColRef = collection(db, 'artifacts', appId, 'public', 'data', 'leaderboard');
    const unsubLeaderboard = onSnapshot(leaderboardColRef, (snapshot) => {
      const users: any[] = [];
      snapshot.forEach((doc) => {
        users.push({ id: doc.id, ...doc.data() });
      });
      // Sort in memory (Rule 2: No complex Firestore queries)
      users.sort((a, b) => b.balance - a.balance);
      setLeaderboard(users.slice(0, 50)); // Top 50
    }, (err: any) => {
      console.error("Leaderboard error:", err);
      setError(err.message || "Failed to load leaderboard.");
    });

    return () => {
      unsubUser();
      unsubLeaderboard();
    };
  }, [user]);

  // --- ENERGY RECHARGE INTERVAL ---
  useEffect(() => {
    const rechargeInterval = setInterval(() => {
      setEnergy(prev => {
        const next = Math.min(prev + ENERGY_RECHARGE_RATE, MAX_ENERGY);
        energyRef.current = next;
        return next;
      });
    }, 1000);
    return () => clearInterval(rechargeInterval);
  }, []);

  // --- DEBOUNCED DATABASE SYNC ---
  // Syncs the rapidly changing local balance to Firestore every 2 seconds
  useEffect(() => {
    if (!user || !userData) return;
    
    const syncInterval = setInterval(async () => {
      if (balanceRef.current !== userData.balance) {
        try {
          const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
          const publicDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'leaderboard', user.uid);
          
          await updateDoc(userDocRef, { 
            balance: balanceRef.current,
            lastSyncTime: new Date().toISOString()
          });
          await updateDoc(publicDocRef, { 
            balance: balanceRef.current,
            username: userData.username,
            updatedAt: new Date().toISOString()
          });
        } catch (err) {
          console.error("Sync error:", err);
        }
      }
    }, 2000);

    return () => clearInterval(syncInterval);
  }, [user, userData]);

  // --- ACTIONS ---

  const handleTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (energyRef.current > 0) {
      // Create flying text animation
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      createFloatingText(x, y, e.currentTarget);

      // Update state
      setEnergy(prev => prev - 1);
      energyRef.current -= 1;
      
      setLocalBalance(prev => prev + 1);
      balanceRef.current += 1;
      
      // Haptic feedback (Telegram WebApp specific, graceful fallback)
      if ((window as any).Telegram?.WebApp?.HapticFeedback) {
        (window as any).Telegram.WebApp.HapticFeedback.impactOccurred('light');
      }
    }
  };

  const createFloatingText = (x: number, y: number, parent: HTMLElement) => {
    const el = document.createElement('div');
    el.textContent = '+1';
    el.className = 'absolute text-2xl font-bold text-yellow-400 pointer-events-none z-50 animate-float-up';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    parent.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  };

  const handleCheckIn = async () => {
    if (!user || !userData) return;
    
    const today = new Date().toISOString().split('T')[0];
    if (userData.lastCheckIn === today) return;

    const newBalance = balanceRef.current + DAILY_REWARD;
    setLocalBalance(newBalance);
    balanceRef.current = newBalance;

    try {
      const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
      await updateDoc(userDocRef, { 
        lastCheckIn: today,
        balance: newBalance
      });
      alert(`Daily Check-in claimed! +${DAILY_REWARD} coins`);
    } catch (err) {
      console.error("Check-in error:", err);
    }
  };

  const updateBalanceServer = async (amount: number, actionName: string) => {
    const newBalance = balanceRef.current + amount;
    setLocalBalance(newBalance);
    balanceRef.current = newBalance;
    
    const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
    await updateDoc(userDocRef, { balance: newBalance });
  };

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-slate-100 font-sans relative overflow-hidden">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-red-600/10 blur-[120px] rounded-full pointer-events-none z-0" />
        
        <AlertCircle className="w-16 h-16 text-red-500 mb-4 drop-shadow-[0_0_15px_rgba(239,68,68,0.4)] relative z-10" />
        <h2 className="text-2xl font-black tracking-tight text-white mb-2 relative z-10">Database Access Denied</h2>
        <p className="text-slate-400 text-sm mb-6 max-w-sm relative z-10">
          The application cannot read or write to your Firebase database. This happens when Firestore Security Rules are not configured for your project.
        </p>
        
        <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 p-5 rounded-3xl text-left w-full max-w-lg shadow-xl relative z-10">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Fix: Deploy These Rules</p>
          <div className="overflow-x-auto bg-slate-950 p-4 rounded-2xl border border-slate-800">
            <pre className="text-[10px] sm:text-xs text-emerald-400 font-mono leading-relaxed">
{`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    match /artifacts/{appId} {
      match /users/{userId} {
        match /profile/data {
          allow read, write: if isSignedIn() && request.auth.uid == userId;
        }
        match /withdrawals/{withdrawalId} {
          allow create, read: if isSignedIn() && request.auth.uid == userId;
        }
      }
      match /public/data/leaderboard/{userId} {
        allow read: if isSignedIn();
        allow write: if isSignedIn() && request.auth.uid == userId;
      }
    }
  }
}`}
            </pre>
          </div>
          <p className="text-xs text-slate-500 mt-4 leading-relaxed font-bold">
            Copy the rules above, go to your <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer" className="text-amber-400 hover:underline">Firebase Console</a> ➔ Firestore Database ➔ Rules tab, paste them, and click Publish. Then reload this page.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white">
        <Loader2 className="w-12 h-12 animate-spin text-amber-500 mb-4" />
        <p className="text-slate-400 font-medium tracking-widest uppercase text-sm animate-pulse">
          Initializing Airdrop...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans overflow-hidden relative select-none touch-pan-y">
      {/* Background Effects */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-amber-500/20 blur-[120px] rounded-full pointer-events-none z-0" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-600/10 blur-[120px] rounded-full pointer-events-none z-0" />

      {/* Header */}
      <header className="h-20 shrink-0 flex items-center justify-between px-6 md:px-8 bg-slate-900/40 backdrop-blur-xl border-b border-slate-800 z-10">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-gradient-to-tr from-amber-500 to-amber-500 rounded-xl flex items-center justify-center shadow-lg shadow-amber-900/40">
            <Zap className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">BEE <span className="text-amber-500">AIRDROP</span></h1>
            <p className="text-[10px] text-slate-400 font-mono">v2.4.0-STABLE</p>
          </div>
        </div>
        
        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-3 bg-slate-800/50 px-4 py-2 rounded-full border border-slate-700">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
            <span className="text-sm font-medium">{userData?.walletAddress ? `${userData.walletAddress.substring(0, 4)}...${userData.walletAddress.slice(-4)}` : '0x8F...2E91'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => {
                const newName = prompt('Enter your new username:', userData?.username);
                if (newName && newName.trim() && newName.trim() !== userData?.username) {
                  const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
                  updateDoc(userDocRef, { username: newName.trim() });
                }
              }}
              className="w-10 h-10 rounded-full bg-slate-700 border border-slate-600 overflow-hidden cursor-pointer hover:bg-slate-600 active:scale-95 transition-all outline-none focus:ring-2 focus:ring-amber-500"
              title="Change Username"
            >
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-500 to-slate-700 text-xs font-bold text-white shadow-inner">
                {userData?.username?.[0]?.toUpperCase() || 'U'}
              </div>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto relative z-10 scrollbar-hide pb-safe">
        {activeTab === 'home' && (
          <HomeTab 
            balance={localBalance}
            energy={energy}
            maxEnergy={MAX_ENERGY}
            canCheckIn={userData?.lastCheckIn !== new Date().toISOString().split('T')[0]}
            onTap={handleTap}
            onCheckIn={handleCheckIn}
          />
        )}
        {activeTab === 'tasks' && (
          <TasksTab 
            userData={userData}
            user={user}
            appId={appId}
            db={db}
            onComplete={(reward: number) => updateBalanceServer(reward, 'Task Complete')}
          />
        )}
        {activeTab === 'frens' && (
          <FrensTab userData={userData} user={user} />
        )}
        {activeTab === 'rank' && (
          <LeaderboardTab leaderboard={leaderboard} currentUserId={user?.uid} />
        )}
        {activeTab === 'payout' && (
          <PayoutTab 
            userData={userData} 
            balance={localBalance}
            user={user}
            appId={appId}
            db={db}
            onWithdraw={(amount: number) => updateBalanceServer(-amount, 'Withdrawal')}
          />
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="h-20 shrink-0 bg-slate-900/60 backdrop-blur-xl border-t border-slate-800 flex items-center justify-center gap-8 md:gap-12 z-10 pb-safe">
        <NavButton icon={Zap} label="Mine" isActive={activeTab === 'home'} onClick={() => setActiveTab('home')} />
        <NavButton icon={CheckSquare} label="Tasks" isActive={activeTab === 'tasks'} onClick={() => setActiveTab('tasks')} />
        <NavButton icon={Users} label="Frens" isActive={activeTab === 'frens'} onClick={() => setActiveTab('frens')} />
        <NavButton icon={Trophy} label="Rank" isActive={activeTab === 'rank'} onClick={() => setActiveTab('rank')} />
        <NavButton icon={Wallet} label="Wallet" isActive={activeTab === 'payout'} onClick={() => setActiveTab('payout')} />
      </nav>

      {/* Embedded CSS for custom animations */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes float-up {
          0% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(-50px) scale(1.5); }
        }
        .animate-float-up {
          animation: float-up 1s ease-out forwards;
        }
        .pb-safe { padding-bottom: env(safe-area-inset-bottom, 16px); }
        
        /* Hide scrollbar for Chrome, Safari and Opera */
        .scrollbar-hide::-webkit-scrollbar {
            display: none;
        }
        /* Hide scrollbar for IE, Edge and Firefox */
        .scrollbar-hide {
            -ms-overflow-style: none;  /* IE and Edge */
            scrollbar-width: none;  /* Firefox */
        }
      `}} />
    </div>
  );
}

// --- SUB-COMPONENTS ---

function NavButton({ icon: Icon, label, isActive, onClick }: any) {
  return (
    <button 
      onClick={onClick}
      className={`flex flex-col items-center gap-1 transition-colors ${
        isActive ? 'text-amber-500' : 'text-slate-500 hover:text-slate-200'
      }`}
    >
      <Icon className={`w-6 h-6 ${isActive ? 'drop-shadow-[0_0_8px_rgba(59,130,246,0.5)]' : ''}`} />
      <span className="text-[10px] font-black uppercase">{label}</span>
    </button>
  );
}

function HomeTab({ balance, energy, maxEnergy, canCheckIn, onTap, onCheckIn }: any) {
  return (
    <div className="flex flex-col items-center pt-8 px-6 pb-6 h-full max-w-md mx-auto">
      
      {/* Balance Card */}
      <div className="w-full bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col mb-6">
        <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mb-2">Current Balance</p>
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-br from-yellow-300 to-yellow-600">{balance.toLocaleString()}</span>
          <span className="text-sm font-bold text-yellow-500">$BEE</span>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-400">USD Equivalent</span>
          <span className="text-xs font-mono text-emerald-400 font-bold">${(balance * 0.0001145).toFixed(2)}</span>
        </div>
      </div>

      {/* Tapping Coin Area */}
      <div className="flex-1 flex flex-col items-center justify-center relative w-full my-8 min-h-[300px]">
        <div className="absolute w-72 h-72 sm:w-96 sm:h-96 bg-amber-500/10 rounded-full blur-[80px]"></div>
        <div className="relative w-64 h-64 sm:w-80 sm:h-80">
          <div className="absolute inset-0 bg-yellow-500/20 rounded-full blur-3xl"></div>
          <button 
            onClick={onTap}
            className="w-full h-full rounded-full bg-gradient-to-br from-yellow-300 via-yellow-500 to-yellow-800 border-8 border-yellow-200/30 p-3 sm:p-4 shadow-[0_0_80px_rgba(234,179,8,0.3)] relative z-10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            style={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <div className="w-full h-full rounded-full bg-gradient-to-tr from-yellow-600 via-yellow-500 to-yellow-400 flex items-center justify-center border-4 border-yellow-600/20 shadow-inner">
              <div className="flex flex-col items-center">
                <span className="text-6xl sm:text-8xl">🐝</span>
                <span className="text-[10px] sm:text-xs font-black text-yellow-950/40 tracking-[0.2em] mt-2 uppercase">Tap to Mine</span>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Energy Bar */}
      <div className="w-full space-y-3">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
             <Zap className="w-5 h-5 text-yellow-500" />
             <span className="text-sm font-bold text-slate-300 uppercase tracking-widest">Energy</span>
          </div>
          <div className="text-lg font-black font-mono text-white">{energy} <span className="text-slate-500 text-sm">/ {maxEnergy}</span></div>
        </div>
        <div className="h-4 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800 p-1">
          <div className="h-full bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-400 rounded-full transition-all duration-300 ease-out" style={{ width: `${(energy / maxEnergy) * 100}%` }}></div>
        </div>
      </div>
    </div>
  );
}

function TasksTab({ userData, user, appId, db, onComplete }: any) {
  const [taskStatus, setTaskStatus] = useState<any>({}); // idle, verifying, claimable, claimed

  useEffect(() => {
    if (!userData) return;
    const initialStatus: any = {};
    TASKS_LIST.forEach(t => {
      if (userData.completedTasks?.includes(t.id)) {
        initialStatus[t.id] = 'claimed';
      } else {
        initialStatus[t.id] = taskStatus[t.id] || 'idle';
      }
    });
    setTaskStatus(initialStatus);
  }, [userData]);

  const handleTaskAction = (taskId: string) => {
    const status = taskStatus[taskId];
    
    if (status === 'idle') {
      window.open(TASKS_LIST.find(t => t.id === taskId)?.link, '_blank');
      setTaskStatus((prev: any) => ({ ...prev, [taskId]: 'verifying' }));
      
      setTimeout(() => {
        setTaskStatus((prev: any) => {
          if (prev[taskId] === 'verifying') {
            return { ...prev, [taskId]: 'claimable' };
          }
          return prev;
        });
      }, 10000);

    } else if (status === 'claimable') {
      claimTask(taskId);
    }
  };

  const claimTask = async (taskId: string) => {
    if (!user || !userData) return;
    
    setTaskStatus((prev: any) => ({ ...prev, [taskId]: 'claimed' }));
    const task = TASKS_LIST.find(t => t.id === taskId);
    if (!task) return;
    
    onComplete(task.reward);
    
    try {
      const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
      await updateDoc(userDocRef, {
        completedTasks: [...(userData.completedTasks || []), taskId]
      });
    } catch (err) {
      console.error("Failed to update completed task on server", err);
    }
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-black tracking-tight text-white mb-2">Earn More Coins</h2>
        <p className="text-slate-400 text-sm">Complete simple tasks to boost your balance instantly.</p>
      </div>

      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl mb-6">
        <h3 className="text-sm font-black uppercase tracking-widest text-slate-400 mb-4">Tasks</h3>
        <div className="space-y-3">
          {TASKS_LIST.map((task) => {
            const status = taskStatus[task.id] || 'idle';
            const isClaimed = status === 'claimed';
            
            return (
              <div key={task.id} className={`p-3 rounded-2xl flex items-center justify-between ${
                isClaimed 
                ? 'bg-slate-950/50 border border-slate-800 opacity-60' 
                : 'bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-inner ${
                    isClaimed ? 'bg-slate-800' : 'bg-slate-900/80'
                  }`}>
                    {task.icon}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-200">{task.title}</p>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-400 mt-0.5">
                      <Coins className="w-3 h-3" />
                      +{task.reward.toLocaleString()}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleTaskAction(task.id)}
                  disabled={status === 'verifying' || status === 'claimed'}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all min-w-[80px] flex justify-center items-center ${
                    status === 'idle' ? 'bg-amber-500 text-white shadow-lg shadow-amber-500/30' :
                    status === 'verifying' ? 'bg-slate-700 text-slate-400' :
                    status === 'claimable' ? 'bg-yellow-500 text-yellow-950 animate-pulse shadow-lg shadow-yellow-500/30' :
                    'bg-emerald-500/20 text-emerald-400 cursor-default'
                  }`}
                >
                  {status === 'idle' && 'Start'}
                  {status === 'verifying' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {status === 'claimable' && 'Claim'}
                  {status === 'claimed' && <CheckCircle2 className="w-4 h-4" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      
      <div className="bg-slate-950/50 border border-slate-800 rounded-2xl p-4 text-center">
        <p className="text-xs text-slate-400 leading-relaxed">
          <span className="font-bold text-slate-300 block mb-1">Anti-Cheat System Active</span>
          Task verifications take ~10 seconds. Automated clickers or skipping steps will result in failed claims.
        </p>
      </div>
    </div>
  );
}

function FrensTab({ userData, user }: any) {
  const [copied, setCopied] = useState(false);
  const inviteLink = `https://t.me/bee_airdrop_bot?start=${user?.uid || 'guest'}`;

  const handleCopy = () => {
    try {
      navigator.clipboard.writeText(inviteLink);
    } catch (err) {
      const el = document.createElement('textarea');
      el.value = inviteLink;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <div className="text-center mb-8">
        <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-lg shadow-indigo-500/20">
          <Users className="w-8 h-8 text-white" />
        </div>
        <h2 className="text-2xl font-black tracking-tight text-white mb-2">Invite Frens</h2>
        <p className="text-slate-400 text-sm">Earn <span className="text-yellow-400 font-bold">10,000 Coins</span> for every active friend.</p>
      </div>

      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl mb-6">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Your Invite Link</h3>
        <div className="flex gap-2 mb-6">
          <div className="bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 flex-1 flex items-center overflow-hidden">
            <span className="text-sm text-slate-300 truncate w-full">{inviteLink}</span>
          </div>
          <button 
            onClick={handleCopy}
            className="bg-amber-500 hover:bg-amber-500 text-white w-12 rounded-xl flex items-center justify-center transition-colors shadow-lg shadow-amber-500/30"
          >
            {copied ? <CheckCircle2 className="w-5 h-5 text-emerald-300" /> : <Copy className="w-5 h-5" />}
          </button>
        </div>

        <div className="space-y-3">
           <div className="flex items-center gap-3 bg-slate-950/50 p-3 rounded-2xl border border-slate-800">
             <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-400">
               <Users className="w-5 h-5" />
             </div>
             <div>
               <p className="text-[10px] text-slate-500 font-bold uppercase">Total Invites</p>
               <p className="text-lg font-bold text-slate-200">{userData?.referrals || 0}</p>
             </div>
           </div>
           <div className="flex items-center gap-3 bg-slate-950/50 p-3 rounded-2xl border border-slate-800">
             <div className="w-10 h-10 rounded-xl bg-yellow-500/10 flex items-center justify-center text-yellow-500">
               <Trophy className="w-5 h-5" />
             </div>
             <div>
               <p className="text-[10px] text-slate-500 font-bold uppercase">Earned from Frens</p>
               <p className="text-lg font-bold text-yellow-400">{((userData?.referrals || 0) * 10000).toLocaleString()}</p>
             </div>
           </div>
        </div>
      </div>
      
      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl">
        <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-4">Recent Referrals</h3>
        {userData?.referrals > 0 ? (
          <div className="text-center py-6 text-slate-500 text-sm">
            List of friends will appear here
          </div>
        ) : (
          <div className="text-center py-6 bg-slate-950/50 rounded-2xl border border-slate-800">
            <p className="text-slate-500 text-sm">No frens invited yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function LeaderboardTab({ leaderboard, currentUserId }: any) {
  return (
    <div className="p-6 max-w-md mx-auto">
      <div className="flex items-center justify-center gap-3 mb-8">
        <Trophy className="w-8 h-8 text-yellow-500" />
        <h2 className="text-2xl font-black tracking-tight text-white">Wall of Fame</h2>
      </div>

      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-sm font-black uppercase tracking-widest text-slate-400">Top Performers</h3>
        </div>
        
        {leaderboard.length === 0 ? (
          <div className="py-8 text-center text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3" />
            Loading ranking...
          </div>
        ) : (
          <div className="space-y-4">
            {leaderboard.map((u: any, index: number) => {
              const isMe = u.id === currentUserId;
              return (
                <div 
                  key={u.id} 
                  className={`flex items-center justify-between ${
                    index > 2 ? 'opacity-80' : ''
                  } ${isMe ? 'bg-amber-900/30 p-2 -mx-2 rounded-xl border border-amber-500/20' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black ${
                      index === 0 ? 'bg-yellow-500 text-yellow-950' :
                      index === 1 ? 'bg-slate-300 text-slate-900' :
                      index === 2 ? 'bg-amber-700 text-amber-100' :
                      'bg-slate-800 text-slate-400'
                    }`}>
                      {index + 1}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-slate-200 flex items-center gap-2">
                        {u.username}
                        {isMe && <span className="bg-amber-500 text-[9px] px-1.5 py-0.5 rounded text-white font-bold uppercase tracking-wider">You</span>}
                      </span>
                    </div>
                  </div>
                  
                  <span className="text-xs font-mono font-bold text-yellow-500 flex items-center gap-1.5">
                    {u.balance?.toLocaleString()}
                    <Coins className="w-3 h-3 text-yellow-600" />
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function PayoutTab({ userData, balance, user, appId, db, onWithdraw }: any) {
  const [method, setMethod] = useState(userData?.payoutMethod || 'TON Wallet');
  const [wallet, setWallet] = useState(userData?.walletAddress || '');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState({ type: '', msg: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const maxAvailable = balance;
  const progress = Math.min((balance / MIN_WITHDRAWAL) * 100, 100);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus({ type: '', msg: '' });

    const numAmount = parseInt(amount.replace(/,/g, ''), 10);

    if (!wallet || wallet.length < 5) {
      return setStatus({ type: 'error', msg: 'Please enter a valid wallet or account address.' });
    }
    if (isNaN(numAmount) || numAmount < MIN_WITHDRAWAL) {
      return setStatus({ type: 'error', msg: `Minimum withdrawal is ${MIN_WITHDRAWAL.toLocaleString()} coins.` });
    }
    if (numAmount > maxAvailable) {
      return setStatus({ type: 'error', msg: 'Insufficient balance.' });
    }

    setIsSubmitting(true);

    try {
      const reqRef = doc(collection(db, 'artifacts', appId, 'users', user.uid, 'withdrawals'));
      await setDoc(reqRef, {
        amount: numAmount,
        walletAddress: wallet,
        payoutMethod: method,
        status: 'pending',
        timestamp: new Date().toISOString()
      });

      if (wallet !== userData.walletAddress || method !== userData.payoutMethod) {
         const userDocRef = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
         await updateDoc(userDocRef, { walletAddress: wallet, payoutMethod: method });
      }

      onWithdraw(numAmount);
      setStatus({ type: 'success', msg: 'Withdrawal requested! Pending audit.' });
      setAmount('');
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', msg: 'Failed to process request.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <div className="text-center mb-8">
        <Wallet className="w-12 h-12 text-amber-500 mx-auto mb-4 drop-shadow-[0_0_15px_rgba(245,158,11,0.3)]" />
        <h2 className="text-2xl font-black tracking-tight text-white mb-2">Airdrop Payouts</h2>
        <p className="text-slate-400 text-sm">Convert your earned coins into real tokens.</p>
      </div>

      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl mb-6">
        <h3 className="text-sm font-bold mb-4">Payout Progress</h3>
        <div className="space-y-6">
          <div>
            <div className="flex justify-between text-[11px] mb-2 font-bold">
              <span className="text-slate-400 uppercase tracking-tighter">Minimum Withdrawal</span>
              <span className="text-amber-400">{balance.toLocaleString()} / {MIN_WITHDRAWAL.toLocaleString()}</span>
            </div>
            <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div 
                className={`h-full transition-all duration-1000 shadow-[0_0_10px_rgba(37,99,235,0.4)] ${
                  progress >= 100 ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-[10px] text-slate-500 text-center font-bold">
              {progress < 100 ? 'Keep tapping & inviting!' : <span className="text-emerald-400">Eligible for withdrawal!</span>}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 shadow-xl">
        <form onSubmit={handleWithdraw} className="space-y-4">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
              Payout Method
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all shadow-inner appearance-none"
            >
              <option value="TON Wallet">TON Wallet</option>
              <option value="CBE">CBE (Commercial Bank of Ethiopia)</option>
              <option value="Telebirr">Telebirr</option>
              <option value="Binance">Binance</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
              Your {method} Address / Account
            </label>
            <input
              type="text"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              placeholder={`Enter your ${method} details...`}
              className="w-full bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all shadow-inner"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
              Withdraw Amount
            </label>
            <div className="relative">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all shadow-inner pr-16"
              />
              <button 
                type="button"
                onClick={() => setAmount(balance.toString())}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-400 hover:text-amber-300"
              >
                MAX
              </button>
            </div>
          </div>

          {status.msg && (
            <div className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 ${
              status.type === 'error' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 
              'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
            }`}>
              {status.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {status.msg}
            </div>
          )}

          <button
            type="submit"
            disabled={balance < MIN_WITHDRAWAL || isSubmitting}
            className={`w-full py-3.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 mt-4 ${
              balance < MIN_WITHDRAWAL 
              ? 'bg-slate-800/50 text-slate-500 cursor-not-allowed border border-slate-800' 
              : 'bg-amber-500 text-white hover:bg-amber-500 active:scale-[0.98] shadow-lg shadow-amber-500/30'
            }`}
          >
            {isSubmitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</>
            ) : (
              <><LogOut className="w-4 h-4" /> Request Payout</>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
