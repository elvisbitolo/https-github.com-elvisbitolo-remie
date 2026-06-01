/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef, FormEvent } from "react";
import { 
  BookOpen, Sparkles, Shield, Heart, Coins, Flame, LogOut, Trophy, 
  Compass, Brain, Sword, CheckCircle2, XCircle, Plus, RefreshCw, 
  UserCheck, Crown, ShoppingBag, Award, Info, Sparkle, ArrowRight, Save
} from "lucide-react";
import { auth, db, googleProvider, OperationType, handleFirestoreError } from "./firebase";
import { 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  signInAnonymously,
  User as FirebaseUser
} from "firebase/auth";
import { 
  doc, 
  setDoc, 
  getDoc, 
  collection, 
  getDocs, 
  query, 
  orderBy, 
  limit 
} from "firebase/firestore";
import { 
  CharacterClass, 
  CHARACTER_DETAILS, 
  UserProgress, 
  Quest, 
  ChallengeItem, 
  ShieldItem, 
  LeaderboardEntry 
} from "./types";

// Standard store inventory
const SHOP_ITEMS: ShieldItem[] = [
  {
    id: "potion_heal",
    name: "Subatomic Elixir",
    description: "Instantly restores 30 Player Health (Hearts). Use in battle dynamically.",
    cost: 15,
    emoji: "🧪",
    effect: "potion_heal"
  },
  {
    id: "extra_hp",
    name: "Aegis Breastplate",
    description: "Permanently boosts maximum Health capacity (Max HP) by +20.",
    cost: 40,
    emoji: "🛡️",
    effect: "extra_hp"
  },
  {
    id: "revive",
    name: "Phoenix Feather",
    description: "Auto-revives you back to 100% health if defeat strikes in quest.",
    cost: 30,
    emoji: "🪶",
    effect: "revive"
  }
];

// Helper to determine XP needed for a given level
function getXPNeededForNextLevel(level: number): number {
  return level * 100;
}

export default function App() {
  // User Authentication & Progress States
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(false);
  const [guestId, setGuestId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [progress, setProgress] = useState<UserProgress | null>(null);
  const [showCreator, setShowCreator] = useState<boolean>(false);
  const [authError, setAuthError] = useState<{ code: string; message: string; domain?: string } | null>(null);

  // Character Creation Form
  const [heroName, setHeroName] = useState<string>("");
  const [selectedClass, setSelectedClass] = useState<CharacterClass>(CharacterClass.MATH_MAGE);

  // Quiz / Battle States
  const [activeQuest, setActiveQuest] = useState<Quest | null>(null);
  const [questSubject, setQuestSubject] = useState<string>("");
  const [customTopic, setCustomTopic] = useState<string>("");
  const [loadingQuest, setLoadingQuest] = useState<boolean>(false);
  
  // Fight Arena Status
  const [currentChallengeIdx, setCurrentChallengeIdx] = useState<number>(0);
  const [selectedAnswerIdx, setSelectedAnswerIdx] = useState<number | null>(null);
  const [hasAnswered, setHasAnswered] = useState<boolean>(false);
  const [monsterHP, setMonsterHP] = useState<number>(100);
  const [playerHP, setPlayerHP] = useState<number>(100);
  const [battleLog, setBattleLog] = useState<string[]>([]);
  const [battleCompleted, setBattleCompleted] = useState<boolean>(false);
  const [battleFailed, setBattleFailed] = useState<boolean>(false);
  const [questDoubleEarnings, setQuestDoubleEarnings] = useState<boolean>(false);

  // Shop and Market Status
  const [shopSuccessMsg, setShopSuccessMsg] = useState<string | null>(null);
  const [shopErrorMsg, setShopErrorMsg] = useState<string | null>(null);

  // Global Rankings state
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingRankings, setLoadingRankings] = useState<boolean>(false);
  
  // Active UI Tabs
  const [activeTab, setActiveTab] = useState<"quests" | "shop" | "leaderboard">("quests");

  // Notifications
  const [levelUpAlert, setLevelUpAlert] = useState<{old: number; new: number} | null>(null);

  // Load guest profile or real user profile helper
  const syncWithFirestore = useCallback(async (uid: string, fallbackProfile?: UserProgress) => {
    try {
      const docRef = doc(db, "students", uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data() as UserProgress;
        setProgress(data);
        setShowCreator(false);
      } else {
        // User profile doesn't exist yet, prompt hero creator
        if (fallbackProfile) {
          await setDoc(docRef, fallbackProfile);
          setProgress(fallbackProfile);
          setShowCreator(false);
        } else {
          setShowCreator(true);
        }
      }
    } catch (err) {
      console.warn("Could not reach Firestore clouds, loading local simulation fallback progress.", err);
      // Fallback local storage backup load
      const localBackup = localStorage.getItem(`quest_profile_${uid}`);
      if (localBackup) {
        setProgress(JSON.parse(localBackup));
        setShowCreator(false);
      } else {
        setShowCreator(true);
      }
    }
  }, []);

  // Listen to Authentication State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoading(true);
      if (user) {
        setCurrentUser(user);
        setIsGuest(false);
        await syncWithFirestore(user.uid);
      } else {
        // Double check local storage if guest was already playing
        const currentGuestId = localStorage.getItem("quest_guest_uid");
        if (currentGuestId) {
          setGuestId(currentGuestId);
          setIsGuest(true);
          const localProfile = localStorage.getItem(`quest_profile_${currentGuestId}`);
          if (localProfile) {
            setProgress(JSON.parse(localProfile));
            setShowCreator(false);
          } else {
            setShowCreator(true);
          }
        } else {
          setCurrentUser(null);
          setProgress(null);
        }
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [syncWithFirestore]);

  // Load Leaderboard Scores
  const fetchRankings = useCallback(async () => {
    setLoadingRankings(true);
    try {
      const colRef = collection(db, "leaderboard");
      const q = query(colRef, orderBy("totalXP", "desc"), limit(20));
      const querySnapshot = await getDocs(q);
      const list: LeaderboardEntry[] = [];
      querySnapshot.forEach((doc) => {
        list.push(doc.data() as LeaderboardEntry);
      });
      setLeaderboard(list);
    } catch (error) {
      console.warn("Leaderboard fetch failed. Generating simulated peers.", error);
      // Beautiful offline academic peer competitors placeholder to avoid empty space
      const fallbackPeers: LeaderboardEntry[] = [
        { userId: "peer1", chosenName: "CodeKnight", characterClass: CharacterClass.MATH_MAGE, level: 9, totalXP: 2450, questsCompleted: 15, timestamp: "" },
        { userId: "peer2", chosenName: "ElementBreaker", characterClass: CharacterClass.SCIENCE_ALCHEMIST, level: 8, totalXP: 1980, questsCompleted: 11, timestamp: "" },
        { userId: "peer3", chosenName: "AardvarkBard", characterClass: CharacterClass.LITERATURE_BARD, level: 7, totalXP: 1420, questsCompleted: 9, timestamp: "" },
        { userId: "peer4", chosenName: "TudorArch", characterClass: CharacterClass.HISTORY_RANGER, level: 5, totalXP: 950, questsCompleted: 6, timestamp: "" }
      ];
      setLeaderboard(fallbackPeers);
    } finally {
      setLoadingRankings(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "leaderboard") {
      fetchRankings();
    }
  }, [activeTab, fetchRankings]);

  // Handle saving high scores back to cloud database
  const saveLeaderboardEntry = async (updatedProgress: UserProgress, uid: string) => {
    try {
      const leadEntry: LeaderboardEntry = {
        userId: uid,
        chosenName: updatedProgress.chosenName,
        characterClass: updatedProgress.characterClass,
        level: updatedProgress.level,
        totalXP: updatedProgress.totalXP,
        questsCompleted: updatedProgress.questsCompleted,
        timestamp: new Date().toISOString()
      };
      await setDoc(doc(db, "leaderboard", uid), leadEntry);
    } catch (err) {
      console.warn("Cannot sync leaderboard high score in current network mode.");
    }
  };

  // Generic Save Profile routine
  const saveProgressData = async (updatedProgress: UserProgress) => {
    setProgress(updatedProgress);
    const uid = currentUser?.uid || guestId;
    if (uid) {
      // Save local backup immediately
      localStorage.setItem(`quest_profile_${uid}`, JSON.stringify(updatedProgress));
      
      // Save to Firebase
      if (currentUser) {
        try {
          await setDoc(doc(db, "students", uid), updatedProgress);
          await saveLeaderboardEntry(updatedProgress, uid);
        } catch (e) {
          console.warn("Firestore save delayed or failed. Running on local cached status.", e);
        }
      }
    }
  };

  // Handle Authentication triggers
  const handleGoogleSignIn = async () => {
    setLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.error("Google Sign In Failure:", error);
      const isUnauthDomain = error?.code === "auth/unauthorized-domain" || String(error).includes("unauthorized-domain");
      if (isUnauthDomain) {
        setAuthError({
          code: "auth/unauthorized-domain",
          message: "Unauthorized Domain Error",
          domain: window.location.hostname
        });
      } else {
        setAuthError({
          code: error?.code || "auth/error",
          message: error?.message || "Sign in pop-up was interrupted or blocked. Feel free to use 'As Academic Guest' below directly!"
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGuestSignIn = () => {
    setLoading(true);
    const newGuestId = `guest_${Date.now()}_${Math.floor(Math.random() * 100)}`;
    localStorage.setItem("quest_guest_uid", newGuestId);
    setGuestId(newGuestId);
    setIsGuest(true);
    
    // Check if progress already exists
    const localProfile = localStorage.getItem(`quest_profile_${newGuestId}`);
    if (localProfile) {
      setProgress(JSON.parse(localProfile));
      setShowCreator(false);
    } else {
      setShowCreator(true);
    }
    setLoading(false);
  };

  const handleLogOut = async () => {
    if (isGuest) {
      localStorage.removeItem("quest_guest_uid");
      setIsGuest(false);
      setGuestId("");
      setProgress(null);
      setShowCreator(false);
    } else {
      try {
        await signOut(auth);
        setCurrentUser(null);
        setProgress(null);
        setShowCreator(false);
      } catch (e) {
        console.error("Logout Error:", e);
      }
    }
  };

  // Form Creation Logic
  const handleCreateHero = async (e: FormEvent) => {
    e.preventDefault();
    if (!heroName.trim()) return;

    const initialProgress: UserProgress = {
      chosenName: heroName.trim().substring(0, 25),
      characterClass: selectedClass,
      level: 1,
      currentXP: 0,
      totalXP: 0,
      coins: 20, // free startup coins
      health: 100,
      maxHealth: 100,
      questsCompleted: 0,
      unlockedTrophies: ["Hero Born 🌟"],
      itemsPurchased: [],
      streakCount: 1,
      lastActiveDate: new Date().toISOString().split('T')[0]
    };

    const uid = currentUser?.uid || guestId;
    if (uid) {
      localStorage.setItem(`quest_profile_${uid}`, JSON.stringify(initialProgress));
      setProgress(initialProgress);
      setShowCreator(false);

      if (currentUser) {
        try {
          await setDoc(doc(db, "students", uid), initialProgress);
          await saveLeaderboardEntry(initialProgress, uid);
        } catch (error) {
          console.warn("Firestore initial creation deferred offline:", error);
        }
      }
    }
  };

  // Fetch / Generate dynamic study review quest via API Route proxy
  const handleGenerateQuest = async (subject: string, topic: string) => {
    if (!progress) return;
    setLoadingQuest(true);
    setQuestSubject(subject);
    
    try {
      const response = await fetch("/api/quests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, topic })
      });
      
      const payload = await response.json();
      
      // Initialize Battle Arena parameters
      setActiveQuest(payload);
      setMonsterHP(100);
      setPlayerHP(progress.health);
      setCurrentChallengeIdx(0);
      setSelectedAnswerIdx(null);
      setHasAnswered(false);
      setBattleCompleted(false);
      setBattleFailed(false);
      
      const details = CHARACTER_DETAILS[progress.characterClass];
      setBattleLog([
        `🔮 Enter the realm of high-school ${subject.toUpperCase()}!`,
        `👹 A fearsome Guardian of the ${payload.topic || "Core Syllabus"} emerges!`,
        `⚔️ Player ${progress.chosenName} (${details.name}) prepares for magic combat!`
      ]);
      
    } catch (error) {
      console.error("Quest forge failed: ", error);
      alert("A temporal anomaly disrupted the quest transmission. Please retry.");
    } finally {
      setLoadingQuest(false);
    }
  };

  // Combat action answer submission logic
  const handleAnswerSubmit = (optionIndex: number) => {
    if (!activeQuest || !progress || hasAnswered) return;
    
    setSelectedAnswerIdx(optionIndex);
    setHasAnswered(true);
    const activeChallenge = activeQuest.challenges[currentChallengeIdx];
    const isCorrect = optionIndex === activeChallenge.correctAnswerIndex;
    
    let nextPlayerHP = playerHP;
    let nextMonsterHP = monsterHP;
    const battleLogs: string[] = [];

    if (isCorrect) {
      const dmg = 20; // 5 correct answers destroys 100 HP monster perfectly!
      nextMonsterHP = Math.max(0, monsterHP - dmg);
      setMonsterHP(nextMonsterHP);
      battleLogs.push(`🎯 CORRECT! You analyzed: "${activeChallenge.options[optionIndex]}"`);
      battleLogs.push(`⚡ Critical hit! You cast an academic spell dealing ${dmg} damage to the dungeon guardian!`);
    } else {
      // Wrong Answer - Student takes damage
      let rawDamage = 25;
      
      // Math Mage mitigates Math mistakes
      if (progress.characterClass === CharacterClass.MATH_MAGE && activeQuest.subject === "math") {
        rawDamage = 15;
        battleLogs.push(`🛡️ Math Mage's Equational Barrier active! Damage reduced to ${rawDamage}!`);
      }
      
      nextPlayerHP = Math.max(0, playerHP - rawDamage);
      setPlayerHP(nextPlayerHP);
      battleLogs.push(`💥 WRONG! Correct value was: "${activeChallenge.options[activeChallenge.correctAnswerIndex]}"`);
      battleLogs.push(`🤮 The guardian counterattacks! You sustain ${rawDamage} damage.`);
    }

    setBattleLog(prev => [...prev, ...battleLogs]);

    // Handle character death protection (autouse Phoenix Feather)
    if (nextPlayerHP <= 0) {
      const inventory = progress.itemsPurchased || [];
      const featherIdx = inventory.indexOf("revive");
      if (featherIdx !== -1) {
        // use feather
        const cleanInv = [...inventory];
        cleanInv.splice(featherIdx, 1);
        nextPlayerHP = progress.maxHealth;
        setPlayerHP(progress.maxHealth);
        setBattleLog(prev => [
          ...prev, 
          `✨ [AUTO-REVIVE] Phoenix Feather consumed! Your vitals flash blue as you are raised back to full ${progress.maxHealth} Health!`
        ]);
        
        // update progress immediately
        const updateFeather = {
          ...progress,
          itemsPurchased: cleanInv
        };
        setProgress(updateFeather);
        localStorage.setItem(`quest_profile_${currentUser?.uid || guestId}`, JSON.stringify(updateFeather));
      }
    }
  };

  // Next Challenge or Final Battle resolution
  const handleProceedNext = async () => {
    if (!activeQuest || !progress) return;

    const isLastChallenge = currentChallengeIdx === activeQuest.challenges.length - 1;

    // Check if player has died
    if (playerHP <= 0) {
      setBattleFailed(true);
      
      // Save minor recovery progress so they aren't discouraged from trying again
      const recoveryXP = 10;
      let nextXP = progress.currentXP + recoveryXP;
      let nextLevel = progress.level;
      let totalXP = progress.totalXP + recoveryXP;
      
      if (nextXP >= getXPNeededForNextLevel(nextLevel)) {
        nextXP -= getXPNeededForNextLevel(nextLevel);
        nextLevel += 1;
      }

      await saveProgressData({
        ...progress,
        level: nextLevel,
        currentXP: nextXP,
        totalXP,
        health: 30 // restore slightly on defeat so they aren't stuck at 0 HP
      });
      return;
    }

    if (!isLastChallenge) {
      // Advance to next quiz card
      setCurrentChallengeIdx(prev => prev + 1);
      setSelectedAnswerIdx(null);
      setHasAnswered(false);
    } else {
      // Quest Completed successfully!
      setBattleCompleted(true);
      
      // Compute rewards
      let xpEarned = activeQuest.rewardXP;
      let coinsEarned = activeQuest.rewardCoins;
      const achievements = [...(progress.unlockedTrophies || [])];

      // Literature Bard insight active
      if (progress.characterClass === CharacterClass.LITERATURE_BARD && activeQuest.subject === "english") {
        xpEarned = Math.round(xpEarned * 1.5);
        coinsEarned = Math.round(coinsEarned * 1.5);
      }

      // Epiphany Scroll item double active
      if (questDoubleEarnings) {
        xpEarned *= 2;
        coinsEarned *= 2;
        setQuestDoubleEarnings(false); // consume
      }

      // Check for first time accomplishment trophies
      const subTrophy = `${activeQuest.subject.toUpperCase()} Vanquisher 🏆`;
      if (!achievements.includes(subTrophy)) {
        achievements.push(subTrophy);
      }

      const totalCompleted = progress.questsCompleted + 1;
      if (totalCompleted === 1 && !achievements.includes("First Step 👣")) {
        achievements.push("First Step 👣");
      }
      if (totalCompleted === 10 && !achievements.includes("Sage Pupil 📜")) {
        achievements.push("Sage Pupil 📜");
      }

      // XP Level Up calculations
      let nextLevel = progress.level;
      let nextXP = progress.currentXP + xpEarned;
      let totalXP = progress.totalXP + xpEarned;

      while (nextXP >= getXPNeededForNextLevel(nextLevel)) {
        nextXP -= getXPNeededForNextLevel(nextLevel);
        nextLevel += 1;
        // Trigger Level up banner
        setLevelUpAlert({ old: progress.level, new: nextLevel });
        // Award level coins
        coinsEarned += 20;
      }

      // Calculate streak boost
      const todayISO = new Date().toISOString().split('T')[0];
      let stepStreak = progress.streakCount;
      if (progress.lastActiveDate && progress.lastActiveDate !== todayISO) {
        const lastDateObj = new Date(progress.lastActiveDate);
        const todayObj = new Date(todayISO);
        const diffDays = Math.round(Math.abs((todayObj.getTime() - lastDateObj.getTime()) / (24 * 60 * 60 * 1000)));
        if (diffDays === 1) {
          stepStreak += 1;
        } else if (diffDays > 1) {
          stepStreak = 1; // reset streak
        }
      }

      const updatedProgressData: UserProgress = {
        ...progress,
        level: nextLevel,
        currentXP: nextXP,
        totalXP,
        coins: progress.coins + coinsEarned,
        health: playerHP, // Keep HP earned through battle
        questsCompleted: totalCompleted,
        unlockedTrophies: achievements,
        streakCount: stepStreak,
        lastActiveDate: todayISO
      };

      await saveProgressData(updatedProgressData);
    }
  };

  // Consume a potion dynamically in-battle to survive
  const handleUsePotionInBattle = () => {
    if (!progress) return;
    const inventory = progress.itemsPurchased || [];
    const potionIdx = inventory.indexOf("potion_heal");

    if (potionIdx === -1) {
      alert("No Subatomic Elixir potions in backpack! Buy some from the Shop map.");
      return;
    }

    const cleanInventory = [...inventory];
    cleanInventory.splice(potionIdx, 1);

    const healedHP = Math.min(progress.maxHealth, playerHP + 35);
    setPlayerHP(healedHP);
    setBattleLog(prev => [...prev, `🧪 Restored HP by 35 using Subatomic Elixir!`]);

    const updatedProfile = {
      ...progress,
      itemsPurchased: cleanInventory
    };
    setProgress(updatedProfile);
    localStorage.setItem(`quest_profile_${currentUser?.uid || guestId}`, JSON.stringify(updatedProfile));
  };

  // Shop purchase handler
  const handleBuyShopItem = async (item: ShieldItem) => {
    if (!progress) return;

    setShopSuccessMsg(null);
    setShopErrorMsg(null);

    if (progress.coins < item.cost) {
      setShopErrorMsg("Insufficient Gold Coins! Go clear more quests to gain treasure.");
      return;
    }

    // Process purchasing
    let updatedMaxHP = progress.maxHealth;
    let updatedHealedHP = progress.health;
    const currentInventory = [...(progress.itemsPurchased || [])];

    if (item.effect === "extra_hp") {
      updatedMaxHP += 20;
      updatedHealedHP += 20; // boost together
    }

    // Push id into backpack array
    currentInventory.push(item.id);

    const updatedProfile: UserProgress = {
      ...progress,
      coins: progress.coins - item.cost,
      maxHealth: updatedMaxHP,
      health: updatedHealedHP,
      itemsPurchased: currentInventory
    };

    await saveProgressData(updatedProfile);
    setShopSuccessMsg(`Successfully bought ${item.emoji} ${item.name}! Added to Inventory.`);
  };

  // Science Alchemist Free Healing logic (Once per active session/battle)
  const [freeHealUsed, setFreeHealUsed] = useState<boolean>(false);
  const handleScienceFreeHeal = () => {
    if (freeHealUsed || !progress) return;
    setFreeHealUsed(true);
    const nextHP = Math.min(progress.maxHealth, playerHP + 20);
    setPlayerHP(nextHP);
    setBattleLog(prev => [...prev, `🧪 [ALCHEMIST SKILL] Subatomic Reactivation! Restored 20 Health for free!`]);
  };

  // Literature Bard double quest reward multiplier
  const handleScrollDoubleTrigger = () => {
    const inventory = progress?.itemsPurchased || [];
    const scrollIdx = inventory.indexOf("extra_hp"); // Or custom scroll item
    if (progress && progress.coins >= 15) {
      // Dynamic activate epiphany scroll
      setQuestDoubleEarnings(true);
      const updatedProfile = {
        ...progress,
        coins: progress.coins - 15
      };
      saveProgressData(updatedProfile);
      alert("📜 Scroll of Epiphany burned! Double rewards will be achieved if you win your next study battle!");
    } else {
      alert("Need at least 15 base coins to activate Sage Study scrolls of wisdom!");
    }
  };

  // Exit battle arena cleanup
  const handleCloseBattleStage = () => {
    setActiveQuest(null);
    setFreeHealUsed(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-100 p-6">
        <div className="animate-spin text-teal-400 mb-4">
          <RefreshCw size={44} />
        </div>
        <p className="text-sm tracking-widest uppercase text-slate-400 font-mono">Initializing RPG Codex...</p>
      </div>
    );
  }

  // Authentication Welcome Interface
  if (!currentUser && !isGuest) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden">
        {/* Ambient atmospheric backdrop */}
        <div className="absolute top-1/4 left-1/4 w-80 h-80 bg-violet-600/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <section id="auth-gate" className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-8 shadow-2xl relative z-10 backdrop-blur-md">
          <div className="text-center mb-8">
            <div className="mx-auto w-16 h-16 bg-gradient-to-br from-teal-400 to-violet-600 rounded-full flex items-center justify-center shadow-lg shadow-teal-500/10 mb-4 animate-pulse">
              <Compass className="text-white" size={32} />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-teal-300 via-cyan-200 to-violet-400 bg-clip-text text-transparent">
              Grade 9 Study Quest
            </h1>
            <p className="text-xs text-slate-400 mt-2 font-mono uppercase tracking-widest">
              A Game of Knowledge &amp; Fate
            </p>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed mb-6 text-center">
            Step into an educational RPG where Grade 9 science, mathematics, literature, and governance are forged into magical interactive challenges.
          </p>

          {authError && (
            <div className="mb-6 p-4 bg-slate-950 border border-rose-500/30 rounded-xl text-xs space-y-2">
              <div className="flex items-center gap-2 text-rose-400 font-semibold uppercase tracking-wider font-mono">
                <XCircle size={14} className="animate-pulse" />
                <span>Security Gateway Blocked</span>
              </div>
              {authError.code === "auth/unauthorized-domain" ? (
                <>
                  <p className="text-slate-300 leading-relaxed font-sans">
                    Firebase Authentication requires the domain <strong className="text-teal-400 font-mono">{authError.domain}</strong> to be added to your Authorized Domains list in the Firebase console.
                  </p>
                  <p className="text-slate-400 font-sans mt-1">
                    👉 Go to <strong className="text-slate-300">Firebase Console &gt; Auth &gt; Settings &gt; Authorized Domains</strong> to authorize it.
                  </p>
                  <p className="text-emerald-400 font-sans mt-2 font-semibold">
                    🛡️ OR directly click &quot;Play as Academic Guest&quot; below to start progressing immediately with local storage!
                  </p>
                </>
              ) : (
                <p className="text-slate-300 font-sans">{authError.message}</p>
              )}
            </div>
          )}

          <footer className="space-y-4">
            <button
              id="google-signin-btn"
              onClick={handleGoogleSignIn}
              className="w-full h-12 flex items-center justify-center gap-3 bg-white hover:bg-slate-50 text-slate-900 font-medium rounded-xl transition-all duration-200 shadow-md hover:scale-[1.02]"
            >
              <strong>G</strong>
              Sign In with Google credentials
            </button>

            <div className="relative flex py-3 items-center">
              <div className="flex-grow border-t border-slate-800"></div>
              <span className="flex-shrink mx-4 text-xs tracking-widest text-slate-500 font-mono uppercase">Or Enter Guest Portal</span>
              <div className="flex-grow border-t border-slate-800"></div>
            </div>

            <button
              id="guest-signin-btn"
              onClick={handleGuestSignIn}
              className="w-full h-12 flex items-center justify-center gap-2 bg-gradient-to-r from-slate-800 to-slate-700 hover:from-slate-700 hover:to-slate-600 text-teal-300 font-medium rounded-xl border border-teal-500/20 transition-all duration-200 hover:scale-[1.02]"
            >
              <UserCheck size={18} />
              Play as Academic Guest
            </button>
          </footer>
        </section>
      </main>
    );
  }

  // Hero Avatar Creator Setup Screen
  if (showCreator || (progress === null)) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center px-4 py-8 relative">
        <div className="absolute top-0 left-0 w-full h-full bg-grid-pattern opacity-10 pointer-events-none"></div>
        <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl z-10">
          <header className="text-center mb-8">
            <h2 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-teal-300 to-violet-400 bg-clip-text text-transparent">
              Forge Your Hero Avatar
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Select your academic clan. Every class possesses unique defensive attributes!
            </p>
          </header>

          <form id="hero-creator-form" onSubmit={handleCreateHero} className="space-y-6">
            <div>
              <label htmlFor="hero-name" className="block text-xs font-mono uppercase tracking-widest text-slate-400 mb-2 font-semibold">
                Student Codex Name
              </label>
              <input
                id="hero-name"
                type="text"
                maxLength={24}
                required
                placeholder="e.g., Hypatia_The_Mage"
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                className="w-full h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 outline-none focus:border-teal-400 transition-all font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-widest text-slate-400 mb-4 font-semibold">
                Choose Classroom Clan
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(CHARACTER_DETAILS) as CharacterClass[]).map((cls) => {
                  const details = CHARACTER_DETAILS[cls];
                  const isSelected = selectedClass === cls;
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      className={`text-left p-4 rounded-xl border transition-all duration-200 flex gap-4 ${
                        isSelected 
                          ? "bg-slate-800/80 border-teal-400 shadow-md shadow-teal-400/10" 
                          : "bg-slate-950 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <span className="text-3xl p-1 bg-slate-900 rounded-lg flex items-center justify-center self-start">
                        {details.emoji}
                      </span>
                      <div>
                        <h4 className="font-bold text-slate-200">{details.name}</h4>
                        <p className="text-xs text-slate-400 mt-1">{details.description}</p>
                        <p className="text-[11px] text-teal-300 mt-2 font-mono flex items-center gap-1">
                          <Shield size={12} />
                          {details.specialSkill}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <footer className="pt-4 border-t border-slate-800 flex justify-between items-center">
              <button
                type="button"
                onClick={handleLogOut}
                className="text-xs text-slate-400 hover:text-slate-200 transition-all font-mono flex items-center gap-1"
              >
                <LogOut size={14} /> Escape Login
              </button>

              <button
                type="submit"
                className="h-12 px-8 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-400 hover:to-cyan-400 text-slate-950 font-bold rounded-xl shadow-lg transition-all transform hover:scale-105 active:scale-95 flex items-center gap-2"
              >
                Assemble Avatar <ArrowRight size={16} />
              </button>
            </footer>
          </form>
        </div>
      </main>
    );
  }

  const currentClassDetails = CHARACTER_DETAILS[progress.characterClass];

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 font-sans pb-16">
      {/* Upper Brand Indicator */}
      <header className="bg-slate-900/40 border-b border-slate-800/80 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl">{currentClassDetails.emoji}</span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-200 leading-tight text-sm tracking-wide">
                  {progress.chosenName}
                </h3>
                <span className="text-[10px] bg-teal-500/10 text-teal-300 border border-teal-500/20 px-1.5 py-0.5 rounded font-mono uppercase">
                  Lvl {progress.level} {currentClassDetails.name}
                </span>
                {isGuest && (
                  <span className="text-[10px] bg-slate-800 text-slate-400 border border-slate-700 px-1.5 py-0.5 rounded font-mono uppercase">
                    GUEST LOCAL
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1">
                {/* Custom functional progress XP bar */}
                <span className="text-[10px] text-slate-400 font-mono">
                  XP: {progress.currentXP}/{getXPNeededForNextLevel(progress.level)}
                </span>
                <div className="w-24 h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div 
                    className="h-full bg-gradient-to-r from-teal-400 to-cyan-400" 
                    style={{ width: `${Math.min(100, (progress.currentXP / getXPNeededForNextLevel(progress.level)) * 100)}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick HUD Metrics */}
          <nav className="flex items-center gap-6">
            <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1 rounded-full border border-slate-800">
              <Heart className="text-rose-500 fill-rose-500" size={14} />
              <span className="text-xs font-mono font-bold text-rose-400">{progress.health}/{progress.maxHealth}</span>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1 rounded-full border border-slate-800">
              <Coins className="text-amber-400" size={14} />
              <span className="text-xs font-mono font-bold text-amber-300">{progress.coins} GP</span>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1 rounded-full border border-slate-800" title="Daily study streak!">
              <Flame className="text-orange-500 animate-pulse" size={14} />
              <span className="text-xs font-mono font-bold text-orange-400">{progress.streakCount} Day Streak</span>
            </div>

            <button
              id="header-logout-btn"
              onClick={handleLogOut}
              className="p-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-full transition-colors text-slate-400 hover:text-slate-200"
              title="Logout current session"
            >
              <LogOut size={14} />
            </button>
          </nav>
        </div>
      </header>

      {/* Main Container Layout */}
      <section className="max-w-6xl mx-auto px-4 mt-8">
        
        {/* Achievements Banner / Level Up alerts */}
        {levelUpAlert && (
          <div className="mb-6 p-5 bg-gradient-to-r from-teal-900/60 to-violet-900/60 border border-teal-500/30 rounded-2xl flex items-center justify-between animate-bounce">
            <div className="flex items-center gap-3">
              <span className="text-4xl">🌟</span>
              <div>
                <h4 className="font-extrabold text-teal-200 text-lg">CLASS LEVEL UP CELEBRATION!</h4>
                <p className="text-sm text-slate-300">
                  Your academic insights have flourished! Level <strong className="text-white">{levelUpAlert.old}</strong> → <strong className="text-teal-300 text-lg">{levelUpAlert.new}</strong>. (+20 Gold awarded)
                </p>
              </div>
            </div>
            <button 
              onClick={() => setLevelUpAlert(null)} 
              className="text-xs bg-teal-500/20 hover:bg-teal-500/40 text-teal-200 py-1.5 px-3 rounded-lg font-mono tracking-widest uppercase"
            >
              Accept Wisdom
            </button>
          </div>
        )}

        {/* Global Navigation Tabs */}
        <div className="flex border-b border-slate-800/80 mb-8 overflow-x-auto gap-2">
          <button
            onClick={() => { setActiveTab("quests"); handleCloseBattleStage(); }}
            className={`pb-3 px-5 font-medium text-sm transition-all flex items-center gap-2 border-b-2 font-mono uppercase tracking-wider ${
              activeTab === "quests" 
                ? "border-teal-400 text-teal-300" 
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Compass size={16} /> Learning Portals
          </button>
          <button
            onClick={() => { setActiveTab("shop"); handleCloseBattleStage(); }}
            className={`pb-3 px-5 font-medium text-sm transition-all flex items-center gap-2 border-b-2 font-mono uppercase tracking-wider ${
              activeTab === "shop" 
                ? "border-teal-400 text-teal-300" 
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShoppingBag size={16} /> Alchemist Market
          </button>
          <button
            onClick={() => { setActiveTab("leaderboard"); handleCloseBattleStage(); }}
            className={`pb-3 px-5 font-medium text-sm transition-all flex items-center gap-2 border-b-2 font-mono uppercase tracking-wider ${
              activeTab === "leaderboard" 
                ? "border-teal-400 text-teal-300" 
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Trophy size={16} /> School Leaderboard
          </button>
        </div>

        {/* Sub-panels container based on selected navigation */}
        {activeTab === "quests" && (
          <div>
            {!activeQuest ? (
              <div className="space-y-8 animate-fade-in">
                {/* Upper description */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex items-center justify-between flex-wrap gap-4">
                  <div className="max-w-xl">
                    <h3 className="text-xl font-bold text-slate-200 flex items-center gap-2">
                      <Brain className="text-teal-400" size={20} /> Ready for Academic Quests?
                    </h3>
                    <p className="text-sm text-slate-400 mt-2">
                      Choose any standard High School Grade 9 portal core subject below, or ask the server's Gemini Sages to forge a customized magical questionnaire based on classes you attended today.
                    </p>
                  </div>
                  
                  {/* Dynamic scroll bonus activator */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col items-center justify-center text-center">
                    <span className="text-xs text-slate-400 font-mono uppercase tracking-wider">Scroll Of Epiphany</span>
                    <button
                      onClick={handleScrollDoubleTrigger}
                      disabled={questDoubleEarnings}
                      className={`mt-2 py-1.5 px-3 rounded text-xs font-mono font-extrabold flex items-center gap-1.5 ${
                        questDoubleEarnings
                          ? "bg-amber-500/15 text-amber-400 border border-amber-500/20"
                          : "bg-gradient-to-r from-teal-500/20 to-violet-500/20 text-teal-300 border border-teal-500/30 hover:border-teal-400 hover:scale-105 transition-all"
                      }`}
                    >
                      <span>📜</span>
                      {questDoubleEarnings ? "Active (2X Rewards Up)" : "Activate for 15 GP"}
                    </button>
                  </div>
                </div>

                {/* Gemini Dynamic Study Quest Forger */}
                <div className="bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-900 border border-violet-500/30 p-6 rounded-2xl">
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="text-violet-400 animate-pulse animate-duration-1000" size={20} />
                    <h4 className="font-extrabold text-slate-100 tracking-wide">Forge Real-Time Gemini Quest</h4>
                  </div>
                  <p className="text-xs text-slate-400 mb-4">
                    Type a customized curriculum topic (e.g. "Linear functions", "Mendelian genetics", "Sonnets", "Ancient Mesopotamian Laws"). The Gemini AI model parses Grade 9 academic guidelines and designs a custom review stage.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="custom-topic-input"
                      type="text"
                      className="flex-grow h-12 bg-slate-950 border border-slate-800 rounded-xl px-4 text-slate-200 text-sm focus:border-violet-400 outline-none font-mono"
                      placeholder="e.g., Photosynthesis reactants versus products"
                      value={customTopic}
                      onChange={(e) => setCustomTopic(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleGenerateQuest("math", customTopic || "General Math Concepts")}
                        className="h-12 px-4 bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 text-xs font-bold rounded-xl border border-teal-500/30 transition-all flex items-center gap-1"
                        disabled={loadingQuest}
                      >
                        📐 Math Portal
                      </button>
                      <button
                        onClick={() => handleGenerateQuest("science", customTopic || "General Physics & Chemistry")}
                        className="h-12 px-4 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold rounded-xl border border-emerald-500/30 transition-all flex items-center gap-1"
                        disabled={loadingQuest}
                      >
                        🧬 Science Portal
                      </button>
                      <button
                        onClick={() => handleGenerateQuest("english", customTopic || "Grammar Metaphors")}
                        className="h-12 px-4 bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 text-xs font-bold rounded-xl border border-violet-500/30 transition-all flex items-center gap-1"
                        disabled={loadingQuest}
                      >
                        ✍️ Literature
                      </button>
                    </div>
                  </div>
                  {loadingQuest && (
                    <div className="mt-4 flex items-center gap-2 text-violet-300 text-xs font-mono animate-pulse">
                      <RefreshCw className="animate-spin" size={14} /> Forge scrolls and brewing challenges...
                    </div>
                  )}
                </div>

                {/* Classic portals representation */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* portal 1 */}
                  <div className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-3xl p-3 bg-teal-500/10 text-teal-300 rounded-xl">📐</span>
                        <span className="text-xs font-mono uppercase tracking-wider text-teal-400">MATH GUILD</span>
                      </div>
                      <h4 className="text-xl font-bold text-slate-100 mt-4">The Linear Equational Realm</h4>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                        Practice solving algebraic linear equalities, calculate slope geometry formulas, and plot linear intercepts inside Euclidean space dungeons.
                      </p>
                    </div>
                    <button
                      onClick={() => handleGenerateQuest("math", "Linear Equations & Slope Coordinates")}
                      className="mt-6 w-full h-10 bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/20 text-teal-300 font-bold rounded-xl text-xs uppercase tracking-widest font-mono transition-all flex items-center justify-center gap-2"
                      disabled={loadingQuest}
                    >
                      Enter Portal <ArrowRight size={14} />
                    </button>
                  </div>

                  {/* portal 2 */}
                  <div className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-3xl p-3 bg-emerald-500/10 text-emerald-300 rounded-xl">🧬</span>
                        <span className="text-xs font-mono uppercase tracking-wider text-emerald-400">SCIENCE ALLIANCE</span>
                      </div>
                      <h4 className="text-xl font-bold text-slate-100 mt-4">Cellular Energy Synthesis</h4>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                        Embark through core biology diagrams. Identify mitochondria activities, chemical reactants patterns, and cellular respiration equations.
                      </p>
                    </div>
                    <button
                      onClick={() => handleGenerateQuest("science", "Cell Biology & Photosynthesis Products")}
                      className="mt-6 w-full h-10 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/20 text-emerald-300 font-bold rounded-xl text-xs uppercase tracking-widest font-mono transition-all flex items-center justify-center gap-2"
                      disabled={loadingQuest}
                    >
                      Enter Portal <ArrowRight size={14} />
                    </button>
                  </div>

                  {/* portal 3 */}
                  <div className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-3xl p-3 bg-violet-500/10 text-violet-300 rounded-xl">🎭</span>
                        <span className="text-xs font-mono uppercase tracking-wider text-violet-400">ENGLISH ASSEMBLY</span>
                      </div>
                      <h4 className="text-xl font-bold text-slate-100 mt-4">Rhetoric of the Bard</h4>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                        Master poetic device metrics. Test your diagnostics on direct similes, metaphors, active alliteration sequences, and dialogue themes.
                      </p>
                    </div>
                    <button
                      onClick={() => handleGenerateQuest("english", "Poetic Devices & Grammar Irony")}
                      className="mt-6 w-full h-10 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/20 text-violet-300 font-bold rounded-xl text-xs uppercase tracking-widest font-mono transition-all flex items-center justify-center gap-2"
                      disabled={loadingQuest}
                    >
                      Enter Portal <ArrowRight size={14} />
                    </button>
                  </div>

                  {/* portal 4 */}
                  <div className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-3xl p-3 bg-amber-500/10 text-amber-300 rounded-xl">🏹</span>
                        <span className="text-xs font-mono uppercase tracking-wider text-amber-400">CIVICS ARCHIVE</span>
                      </div>
                      <h4 className="text-xl font-bold text-slate-100 mt-4">Chronicles of Governance</h4>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                        Demystify global sovereign state blueprints. Solve questions detailing separation of powers, civil charters, and historical democracy centers.
                      </p>
                    </div>
                    <button
                      onClick={() => handleGenerateQuest("history", "Civics & Governance structures")}
                      className="mt-6 w-full h-10 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/20 text-amber-300 font-bold rounded-xl text-xs uppercase tracking-widest font-mono transition-all flex items-center justify-center gap-2"
                      disabled={loadingQuest}
                    >
                      Enter Portal <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* ACTIVE INTERACTIVE BATTLE STAGE */
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 animate-fade-in">
                {/* Battle Stage Sidebar Vitals */}
                <div className="lg:col-span-1 space-y-6">
                  {/* Guardian Monster Box */}
                  <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-6 relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-2 bg-rose-500/15 text-rose-400 text-[10px] font-mono rounded-bl border-l border-b border-rose-500/20 uppercase">
                      Enemy Boss
                    </div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-4xl animate-bounce">👹</span>
                      <div>
                        <span className="text-xs uppercase text-slate-400 tracking-wider font-mono">Dungeon Guardian</span>
                        <h4 className="font-extrabold text-slate-100 text-sm">
                          {activeQuest.title.substring(0, 32)}
                        </h4>
                      </div>
                    </div>

                    <div className="space-y-2 mt-4">
                      {/* Guardian HP */}
                      <div className="flex justify-between text-xs font-mono">
                        <span className="text-slate-400">Guardian Vital HP</span>
                        <span className="text-rose-400 font-bold">{monsterHP}/100</span>
                      </div>
                      <div className="w-full h-3 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-rose-500 to-red-600 transition-all duration-300" 
                          style={{ width: `${monsterHP}%` }}
                        ></div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 italic mt-4 leading-relaxed">
                      "{activeQuest.description}"
                    </p>
                  </div>

                  {/* Player Battle Status Bar */}
                  <div className="bg-slate-900 border border-teal-500/20 rounded-2xl p-6">
                    <h5 className="text-xs font-mono text-slate-400 uppercase tracking-widest mb-4">Your Battle stats</h5>
                    <div className="flex items-center gap-3">
                      <span className="text-3xl">{currentClassDetails.emoji}</span>
                      <div>
                        <p className="font-bold text-slate-200">{progress.chosenName}</p>
                        <p className="text-xs text-teal-300 font-mono">{currentClassDetails.name}</p>
                      </div>
                    </div>

                    {/* Dynamic Vitals Health */}
                    <div className="space-y-2 mt-6">
                      <div className="flex justify-between items-center text-xs font-mono">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Heart size={12} className="text-rose-500" /> Vitals HP
                        </span>
                        <span className="text-rose-400 font-extrabold">{playerHP}/{progress.maxHealth}</span>
                      </div>
                      <div className="w-full h-3 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all" 
                          style={{ width: `${(playerHP / progress.maxHealth) * 100}%` }}
                        ></div>
                      </div>
                    </div>

                    {/* Combat Quick Backpack Actions */}
                    <div className="mt-8 pt-6 border-t border-slate-800 space-y-4">
                      <h6 className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">Quick Backpack items</h6>
                      
                      {/* Health restoration elixir potion */}
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-xs text-slate-300 font-mono flex items-center gap-1">
                          🧪 Potions: {(progress.itemsPurchased?.filter(i => i === "potion_heal").length) || 0}
                        </span>
                        <button
                          onClick={handleUsePotionInBattle}
                          disabled={!(progress.itemsPurchased?.includes("potion_heal") && playerHP < progress.maxHealth)}
                          className="py-1 px-3 bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/30 rounded text-[10px] text-teal-300 font-mono font-bold disabled:opacity-40 transition-all uppercase"
                        >
                          Heal 35 HP
                        </button>
                      </div>

                      {/* Chemical Alchemist Dynamic Free Active Recharge skill */}
                      {progress.characterClass === CharacterClass.SCIENCE_ALCHEMIST && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-xs text-emerald-300 font-mono flex items-center gap-1">
                            🧬 Subatomic Recover
                          </span>
                          <button
                            onClick={handleScienceFreeHeal}
                            disabled={freeHealUsed || playerHP === progress.maxHealth}
                            className="py-1 px-3 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 rounded text-[10px] text-emerald-300 font-mono font-bold disabled:opacity-40 transition-all uppercase"
                          >
                            {freeHealUsed ? "Used (1/Quest)" : "Cast FREE (+20)"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={handleCloseBattleStage}
                    className="w-full h-11 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded-xl text-xs font-mono text-slate-300 uppercase tracking-wider transition-all"
                  >
                    🏳️ Flee Battle Area
                  </button>
                </div>

                {/* Main Challenge Interface Area */}
                <div className="lg:col-span-2 space-y-6">
                  
                  {/* Success finish screen */}
                  {battleCompleted ? (
                    <div className="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-8 text-center shadow-xl relative">
                      <span className="text-6xl p-4 bg-emerald-500/10 rounded-full inline-block mb-6 text-emerald-400 animate-bounce">🏆</span>
                      <h3 className="text-3xl font-black text-emerald-300 uppercase tracking-wide">Dungeon Conquered!</h3>
                      <p className="text-sm text-slate-300 mt-3 max-w-md mx-auto leading-relaxed">
                        Sensational logic! You have successfully resolved all curriculum challenges and vanquished the fearsome Boss!
                      </p>

                      <div className="grid grid-cols-2 gap-4 max-w-sm mx-auto my-8">
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                          <span className="text-xs text-slate-400 font-mono uppercase block">XP Recieved</span>
                          <span className="text-xl font-bold font-mono text-teal-300">+{activeQuest.rewardXP} XP</span>
                        </div>
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                          <span className="text-xs text-slate-400 font-mono uppercase block">Sovereign Coins</span>
                          <span className="text-xl font-bold font-mono text-amber-300">+{activeQuest.rewardCoins} GP</span>
                        </div>
                      </div>

                      <button
                        onClick={handleCloseBattleStage}
                        className="h-12 px-8 bg-gradient-to-r from-emerald-400 to-teal-500 hover:from-emerald-300 hover:to-teal-400 text-slate-950 font-bold rounded-xl shadow-lg transition-all"
                      >
                        Return to Dashboard Map
                      </button>
                    </div>
                  ) : battleFailed ? (
                    /* DEFEATED SCREEN */
                    <div className="bg-slate-900/90 border border-red-500/30 rounded-2xl p-8 text-center shadow-xl">
                      <span className="text-6xl p-4 bg-red-500/10 rounded-full inline-block mb-6 text-red-500">💀</span>
                      <h3 className="text-3xl font-black text-red-400 uppercase tracking-wide">Hero Fallen!</h3>
                      <p className="text-sm text-slate-300 mt-3 max-w-sm mx-auto leading-relaxed">
                        The quiz master's attacks overwhelmed your core attributes. Go to the Alchemist shop to purchase Subatomic Elixirs, or try an easier topic configuration.
                      </p>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 max-w-xs mx-auto my-6">
                        <span className="text-xs text-slate-400 font-mono uppercase block">Defeat Consolation Reward</span>
                        <span className="text-base font-bold font-mono text-teal-300">+10 Recovery XP</span>
                      </div>

                      <button
                        onClick={handleCloseBattleStage}
                        className="h-12 px-8 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl border border-slate-700 transition-all"
                      >
                        Retreive Wisdom &amp; Try Again
                      </button>
                    </div>
                  ) : (
                    /* ACTIVE QUESTION CARD */
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 border-b border-slate-800 pb-4">
                        <span className="text-xs font-mono text-slate-400 uppercase tracking-widest font-semibold flex flex-wrap items-center gap-1.5">
                          <BookOpen size={14} className="text-teal-400" />
                          <span>Topic: {activeQuest.topic || activeQuest.subject}</span>
                          
                          {activeQuest.source === "gemini" && (
                            <span className="text-[10px] ml-1 sm:ml-2 font-mono bg-violet-600/15 text-violet-300 px-2 py-0.5 rounded border border-violet-500/20 flex items-center gap-1">
                              <Sparkle size={10} className="animate-pulse text-violet-400" /> FORGED BY GEMINI AI
                            </span>
                          )}
                          {activeQuest.source === "fallback" && (
                            <span className="text-[10px] ml-1 sm:ml-2 font-mono bg-amber-600/15 text-amber-300 px-2 py-0.5 rounded border border-amber-500/20 flex items-center gap-1" title="The AI sages are currently contemplative. Loaded a pristine offline review battle quest!">
                              ⚠️ TEMPORARY FALLBACK QUEST
                            </span>
                          )}
                          {activeQuest.source === "local" && (
                            <span className="text-[10px] ml-1 sm:ml-2 font-mono bg-blue-600/15 text-blue-300 px-2 py-0.5 rounded border border-blue-500/20 flex items-center gap-1">
                              🏛️ LOCAL PORTAL TEMPLATE
                            </span>
                          )}
                        </span>
                        <span className="text-xs font-mono bg-slate-950 px-2.5 py-1 rounded border border-slate-800 text-teal-300 font-bold self-start sm:self-auto">
                          Question {currentChallengeIdx + 1} of {activeQuest.challenges.length}
                        </span>
                      </div>

                      <div className="space-y-4">
                        <p className="text-lg font-bold text-slate-100 leading-relaxed font-sans">
                          {activeQuest.challenges[currentChallengeIdx].question}
                        </p>

                        {/* Interactive answers list */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                          {activeQuest.challenges[currentChallengeIdx].options.map((opt, oIdx) => {
                            const isSelected = selectedAnswerIdx === oIdx;
                            const isCorrect = oIdx === activeQuest.challenges[currentChallengeIdx].correctAnswerIndex;
                            
                            let buttonBg = "bg-slate-950 border-slate-800 hover:border-slate-700";
                            if (hasAnswered) {
                              if (isCorrect) {
                                buttonBg = "bg-emerald-950/40 border-emerald-500 text-emerald-200";
                              } else if (isSelected) {
                                buttonBg = "bg-rose-950/40 border-rose-500 text-rose-200";
                              } else {
                                buttonBg = "bg-slate-950 border-slate-800 opacity-60";
                              }
                            } else if (isSelected) {
                              buttonBg = "bg-slate-800 border-teal-400 text-teal-300";
                            }

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() => handleAnswerSubmit(oIdx)}
                                disabled={hasAnswered}
                                className={`text-left p-4 rounded-xl border transition-all text-sm flex gap-3 ${buttonBg}`}
                              >
                                <span className="font-mono text-slate-500 font-bold">{String.fromCharCode(65 + oIdx)}.</span>
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Retro Battle Narrative logs */}
                      <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 font-mono text-[11px] leading-relaxed">
                        <div className="text-slate-400 font-bold text-xs uppercase tracking-widest mb-2 border-b border-slate-800/60 pb-1 flex items-center gap-1">
                          <Sword size={12} className="text-rose-400 animate-pulse" /> Combat Log Output
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1.5 scrollbar-thin">
                          {battleLog.slice(-5).map((log, lIdx) => (
                            <p key={lIdx} className={log.includes("💥") ? "text-rose-400" : log.includes("🎯") || log.includes("✨") ? "text-emerald-400" : "text-slate-300"}>
                              {log}
                            </p>
                          ))}
                        </div>
                      </div>

                      {/* Display explanation once answers have been submitted */}
                      {hasAnswered && (
                        <div className="p-4 bg-slate-950 border-l-4 border-slate-800 rounded-lg flex gap-3 animate-fade-in">
                          <Info className="flex-shrink-0 text-teal-400 mt-0.5" size={16} />
                          <div>
                            <span className="text-xs font-mono font-bold uppercase block text-teal-400 mb-1">Pedagogical Review</span>
                            <p className="text-xs text-slate-400 leading-relaxed">
                              {activeQuest.challenges[currentChallengeIdx].explanation}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="pt-4 border-t border-slate-800/80 flex justify-end">
                        {hasAnswered && (
                          <button
                            id="proceed-active-challenge-btn"
                            onClick={handleProceedNext}
                            className="h-11 px-6 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-400 hover:to-cyan-400 text-slate-950 font-extrabold rounded-lg text-xs uppercase tracking-widest font-mono transition-transform active:scale-95 flex items-center gap-1.5"
                          >
                            <span>Proceed Spell</span> 
                            <ArrowRight size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ALCHEMIST SHOP MARKET TABS */}
        {activeTab === "shop" && (
          <div className="space-y-6 animate-fade-in">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
                  <ShoppingBag size={22} className="text-amber-400 animate-pulse" /> The Cosmological Alchemist Shelf
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-xl">
                  Exchange magical Gold Coins obtained from academic study portal battles to stock up on healing elixirs or purchase durable maximum health defense gears!
                </p>
              </div>
              <div className="bg-slate-950 p-3 px-5 rounded-full border border-slate-800 flex items-center gap-2">
                <Coins className="text-amber-400" size={18} />
                <span className="text-sm font-mono font-bold text-amber-300">{progress.coins} GP</span>
              </div>
            </div>

            {shopSuccessMsg && (
              <div className="p-4 bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 rounded-xl text-center text-xs font-mono flex items-center justify-center gap-2">
                <CheckCircle2 size={16} /> {shopSuccessMsg}
              </div>
            )}

            {shopErrorMsg && (
              <div className="p-4 bg-rose-950/40 border border-rose-500/30 text-rose-300 rounded-xl text-center text-xs font-mono flex items-center justify-center gap-2">
                <XCircle size={16} /> {shopErrorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {SHOP_ITEMS.map((item) => {
                const quantityInChest = (progress.itemsPurchased || []).filter(id => id === item.id).length;
                return (
                  <div key={item.id} className="bg-slate-900 border border-slate-800 hover:border-slate-700/80 rounded-2xl p-5 flex flex-col justify-between transition-all">
                    <div>
                      <div className="flex justify-between items-start">
                        <span className="text-4xl p-2 bg-slate-950 rounded-xl border border-slate-800/60 inline-block">{item.emoji}</span>
                        <span className="text-[10px] uppercase font-mono font-bold px-2 py-1 bg-slate-950 rounded text-slate-400 border border-slate-800">
                          Owned: {quantityInChest}
                        </span>
                      </div>
                      <h4 className="font-bold text-slate-100 mt-4 text-base">{item.name}</h4>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">{item.description}</p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between">
                      <span className="text-sm font-mono font-bold text-amber-300 flex items-center gap-1">
                        <Coins size={14} /> {item.cost} GP
                      </span>
                      <button
                        onClick={() => handleBuyShopItem(item)}
                        className="py-1.5 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-xs uppercase font-mono tracking-widest transition-transform active:scale-95"
                      >
                        Acquire Spell
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Backdrop Inventory visualization box */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
              <h4 className="text-xs font-mono uppercase text-slate-400 mb-4 tracking-widest font-semibold">Your Backpack inventory</h4>
              <div className="flex flex-wrap gap-3">
                {progress.itemsPurchased && progress.itemsPurchased.length > 0 ? (
                  progress.itemsPurchased.map((itemId, idx) => {
                    const mappedItem = SHOP_ITEMS.find(it => it.id === itemId);
                    return (
                      <span 
                        key={idx} 
                        className="p-2 py-1 bg-slate-950 text-slate-300 border border-slate-800 rounded-lg text-xs font-mono flex items-center gap-1.5"
                      >
                        <span>{mappedItem?.emoji || "🔮"}</span>
                        <span>{mappedItem?.name || itemId}</span>
                      </span>
                    );
                  })
                ) : (
                  <span className="text-xs text-slate-500 font-mono italic">Backpack is currently empty. Go acquire magical elements to defeat bosses easily!</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STUDY LEADERBOARDS TABS */}
        {activeTab === "leaderboard" && (
          <div className="space-y-6 animate-fade-in">
            <header className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex justify-between items-center flex-wrap gap-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
                  <Crown className="text-yellow-400 animate-pulse" size={20} /> Grade 9 Academic Leaderboard
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Track dynamic classroom peers and strive for global educational supremacy! Updates with live results.
                </p>
              </div>

              <button
                onClick={fetchRankings}
                disabled={loadingRankings}
                className="py-2 px-4 bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-xl text-xs font-mono flex items-center gap-1.5 transition-all"
              >
                <RefreshCw size={12} className={loadingRankings ? "animate-spin" : ""} /> Refresh Sages
              </button>
            </header>

            {loadingRankings ? (
              <div className="text-center py-12 text-slate-400 animate-pulse font-mono text-sm">
                Recalculating classroom codices...
              </div>
            ) : (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 font-mono text-xs uppercase text-slate-400">
                      <th className="py-4 px-6 text-center w-16">Rank</th>
                      <th className="py-4 px-6">Avatar Hero</th>
                      <th className="py-4 px-6 text-center">Class / Clan</th>
                      <th className="py-4 px-6 text-center">Active Level</th>
                      <th className="py-4 px-6 text-right">Accumulated XP</th>
                      <th className="py-4 px-6 text-center">Quests Conquered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.length > 0 ? (
                      leaderboard.map((user, index) => {
                        const isSelf = user.userId === (currentUser?.uid || guestId);
                        const classIcon = CHARACTER_DETAILS[user.characterClass as CharacterClass]?.emoji || "🧙‍♂️";
                        const className = CHARACTER_DETAILS[user.characterClass as CharacterClass]?.name || user.characterClass;
                        
                        let rankBadge = `${index + 1}`;
                        if (index === 0) rankBadge = "🥇";
                        if (index === 1) rankBadge = "🥈";
                        if (index === 2) rankBadge = "🥉";

                        return (
                          <tr 
                            key={user.userId + "_" + index} 
                            className={`border-b border-slate-800 last:border-0 hover:bg-slate-800/30 transition-colors ${
                              isSelf ? "bg-teal-500/10 border-l-4 border-l-teal-400" : ""
                            }`}
                          >
                            <td className="py-4 px-6 text-center font-mono font-bold text-slate-200">{rankBadge}</td>
                            <td className="py-4 px-6">
                              <div className="flex items-center gap-2">
                                <span className="text-lg">{classIcon}</span>
                                <span className={`font-bold ${isSelf ? "text-teal-300" : "text-slate-100"}`}>
                                  {user.chosenName}
                                </span>
                                {isSelf && (
                                  <span className="text-[9px] font-mono uppercase bg-teal-500/20 text-teal-300 px-1 py-0.2 rounded">
                                    You
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-4 px-6 text-center text-xs font-mono text-slate-400">{className}</td>
                            <td className="py-4 px-6 text-center font-mono font-bold text-slate-300">Level {user.level}</td>
                            <td className="py-4 px-6 text-right font-mono font-extrabold text-teal-300">{user.totalXP.toLocaleString()}</td>
                            <td className="py-4 px-6 text-center font-mono text-slate-400">{user.questsCompleted} Quests</td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs font-mono text-slate-500 italic">No competitors mapped yet. Be the first to claim high scores!</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        )}

      </section>
    </main>
  );
}
