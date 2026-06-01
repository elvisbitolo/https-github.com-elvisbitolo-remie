/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum CharacterClass {
  MATH_MAGE = "MATH_MAGE",
  SCIENCE_ALCHEMIST = "SCIENCE_ALCHEMIST",
  LITERATURE_BARD = "LITERATURE_BARD",
  HISTORY_RANGER = "HISTORY_RANGER",
}

export interface CharacterInfo {
  name: string;
  emoji: string;
  description: string;
  specialSkill: string;
}

export const CHARACTER_DETAILS: Record<CharacterClass, CharacterInfo> = {
  [CharacterClass.MATH_MAGE]: {
    name: "Math Mage",
    emoji: "🧙‍♂️",
    description: "Casts high-precision arithmetic spells to unravel complex equations.",
    specialSkill: "Equational Barrier (Slightly reduced damage on math mistakes)",
  },
  [CharacterClass.SCIENCE_ALCHEMIST]: {
    name: "Science Alchemist",
    emoji: "🧪",
    description: "Mixes reactive elements to formulate scientific solutions.",
    specialSkill: "Subatomic Reactivation (Free minor heal once per battle)",
  },
  [CharacterClass.LITERATURE_BARD]: {
    name: "Literature Bard",
    emoji: "🎭",
    description: "Weaves elegant vocabulary and rhetorical sonnets to decipher texts.",
    specialSkill: "Rhetorical Insight (Cheaply double your quiz earnings)",
  },
  [CharacterClass.HISTORY_RANGER]: {
    name: "History Ranger",
    emoji: "🏹",
    description: "Navigates ancient timelines to chart the path of governance.",
    specialSkill: "Epoch Sight (Removes one incorrect choice instantly)",
  },
};

export interface ChallengeItem {
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
}

export interface Quest {
  id: string;
  subject: "math" | "science" | "english" | "history";
  topic: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXP: number;
  difficulty: "Easy" | "Medium" | "Hard";
  challenges: ChallengeItem[];
  source?: string;
}

export interface ShieldItem {
  id: string;
  name: string;
  description: string;
  cost: number;
  emoji: string;
  effect: "extra_hp" | "potion_heal" | "revive";
}

export interface UserProgress {
  chosenName: string;
  characterClass: CharacterClass;
  level: number;
  currentXP: number;
  totalXP: number;
  coins: number;
  health: number;
  maxHealth: number;
  questsCompleted: number;
  unlockedTrophies: string[];
  itemsPurchased: string[]; // item IDs
  streakCount: number;
  lastActiveDate: string | null; // ISO Date
}

export interface LeaderboardEntry {
  userId: string;
  chosenName: string;
  characterClass: CharacterClass;
  level: number;
  totalXP: number;
  questsCompleted: number;
  timestamp: string;
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: string;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}
