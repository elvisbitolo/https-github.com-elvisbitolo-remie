/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
app.use(express.json());

const PORT = 3000;

// Shared Gemini server initialization with telemetry user-agent header
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;
if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
} else {
  console.warn("WARNING: GEMINI_API_KEY environment variable is not defined. Falling back to local curriculum generator.");
}

// Curriculum fallback questions database (to guarantee perfect operation if AI keys are unconfigured)
const LOCAL_CURRICULUM: Record<string, Array<{
  title: string;
  topic: string;
  description: string;
  difficulty: "Easy" | "Medium" | "Hard";
  challenges: Array<{
    question: string;
    options: string[];
    correctAnswerIndex: number;
    explanation: string;
  }>;
}>> = {
  math: [
    {
      title: "The Linear Equational Realm",
      topic: "Linear Equations",
      description: "Solve linear mystical puzzles and master coordinate transformations.",
      difficulty: "Medium",
      challenges: [
        {
          question: "Solve for x: 3x - 7 = 14",
          options: ["x = 5", "x = 7", "x = 21", "x = 10"],
          correctAnswerIndex: 1,
          explanation: "Add 7 to both sides of the equation to get 3x = 21, then divide by 3 to get x = 7."
        },
        {
          question: "What is the slope of the line passing through points (2, 3) and (5, 9)?",
          options: ["Slope = 2", "Slope = 3", "Slope = 4", "Slope = 1/2"],
          correctAnswerIndex: 0,
          explanation: "Using the slope formula m = (y2 - y1) / (x2 - x1), we get (9 - 3) / (5 - 2) = 6 / 3 = 2."
        },
        {
          question: "Solve the linear inequality representation: 2x + 4 < 12",
          options: ["x < 8", "x > 4", "x < 4", "x > 8"],
          correctAnswerIndex: 2,
          explanation: "Subtract 4 from both sides to get 2x < 8. Then divide by 2 to obtain x < 4."
        },
        {
          question: "Which equation is perpendicular to y = -3x + 2?",
          options: ["y = -3x - 1", "y = 3x + 4", "y = (1/3)x + 7", "y = -(1/3)x + 5"],
          correctAnswerIndex: 2,
          explanation: "Perpendicular lines carry slopes that are negative reciprocals of one another. The negative reciprocal of -3 is 1/3."
        },
        {
          question: "What is the y-intercept of the linear equation 5x - 2y = 10?",
          options: ["y = 5", "y = -5", "y = 2", "y = -2"],
          correctAnswerIndex: 1,
          explanation: "Set x = 0 in the equation: -2y = 10, which leads to y = -5."
        }
      ]
    }
  ],
  science: [
    {
      title: "Cellular Energy Synthesis",
      topic: "Cell Biology & Photosynthesis",
      description: "Harness light molecules and navigate through mitochondria dungeons.",
      difficulty: "Medium",
      challenges: [
        {
          question: "What chemical substance gives chloroplast pigment granules their green hue?",
          options: ["Carotenoids", "Chlorophyll", "Hemoglobin", "Melanin"],
          correctAnswerIndex: 1,
          explanation: "Chlorophyll is the primary pigment molecule that absorbs sunlight energy inside plant chloroplast systems."
        },
        {
          question: "Which cellular organelle is famously referred to as the powerhouse of eukaryotic cells?",
          options: ["Mitochondrion", "Ribosome", "Golgi apparatus", "Lysosome"],
          correctAnswerIndex: 0,
          explanation: "Mitochondria produce adenosine triphosphate (ATP), the primary energy currency of biological cellular life."
        },
        {
          question: "What are the core reactant inputs needed for the process of photosynthesis?",
          options: ["Oxygen and Sugars", "Water, Carbon Dioxide, and Sunlight", "Nitrogen and Carbon Monoxide", "Glucose and Minerals"],
          correctAnswerIndex: 1,
          explanation: "Photosynthesis takes in Carbon Dioxide, Water, and solar photons to generate organic glucose sugars and byproduct Oxygen."
        },
        {
          question: "In what cell division phase do chromosomes align along the central equatorial plate?",
          options: ["Prophase", "Metaphase", "Anaphase", "Telophase"],
          correctAnswerIndex: 1,
          explanation: "During Metaphase (M for Middle), chromosomes line up perfectly along the spindle center line."
        },
        {
          question: "What is the term for water dispersing through a semipermeable membrane from low to high concentration?",
          options: ["Active Transport", "Osmosis", "Photosynthesis", "Endocytosis"],
          correctAnswerIndex: 1,
          explanation: "Osmosis is the spontaneous passive diffusion movement of pure water molecules across membranes."
        }
      ]
    }
  ],
  english: [
    {
      title: "Rhetoric of the Bard",
      topic: "Poetic Devices & Literary Terms",
      description: "Weave figurative sonnets and defend against the army of hyperbole.",
      difficulty: "Easy",
      challenges: [
        {
          question: "Identify the poetic device: 'The sunflowers nodded in the gentle summer breeze.'",
          options: ["Metaphor", "Personification", "Hyperbole", "Alliteration"],
          correctAnswerIndex: 1,
          explanation: "Nodding is a human characteristic applied to non-human elements (sunflowers), which exemplifies Personification."
        },
        {
          question: "What is a comparative statement directly placing two separate subjects alongside using 'like' or 'as'?",
          options: ["Metaphor", "Simile", "Oxymoron", "Onomatopoeia"],
          correctAnswerIndex: 1,
          explanation: "Similes leverage comparative trigger words such as 'like' or 'as', whereas metaphors state direct identity relations (e.g., 'he is a lion')."
        },
        {
          question: "Identify the literary device used in: 'Sarah's subtle smile suddenly saved the sad situation.'",
          options: ["Onomatopoeia", "Alliteration", "Allusion", "Irony"],
          correctAnswerIndex: 1,
          explanation: "Alliteration is the repetition of the identical consonant sound starting successive words close together (the 's' sound here)."
        },
        {
          question: "Which of the following describes situational irony?",
          options: [
            "A outcome that is exactly the opposite of what was reasonably expected",
            "An exaggeration to make a strong points",
            "A reference to a historical event",
            "A word mimicking the sound it describes"
          ],
          correctAnswerIndex: 0,
          explanation: "Situational irony occurs when the actions or events in a sequence yield results completely contrasting with logical expectation."
        },
        {
          question: "What is the primary message or underlying lesson of a story called?",
          options: ["Tone", "Plot", "Theme", "Climax"],
          correctAnswerIndex: 2,
          explanation: "The theme is the key underlying moral, central philosophy, or message conveyed within literary compositions."
        }
      ]
    }
  ],
  history: [
    {
      title: "Chronicles of Governance",
      topic: "Civics & Ancient Democracies",
      description: "Navigate historical charts and compare system covenants across civilizations.",
      difficulty: "Hard",
      challenges: [
        {
          question: "Which ancient European city-state is recognized as the birthplace of direct democratic assembly?",
          options: ["Ancient Sparta", "Ancient Rome", "Classical Athens", "Alexandria"],
          correctAnswerIndex: 2,
          explanation: "Athens developed an early form of direct participatory democracy around the 5th century BCE."
        },
        {
          question: "What historic English document signed in 1215 established limits on autocratic monarchial power?",
          options: ["The Treaty of Versailles", "The Magna Carta", "The Bill of Rights", "The Declaration of Independence"],
          correctAnswerIndex: 1,
          explanation: "The Magna Carta (Great Charter) established that monarchy was not above common absolute laws."
        },
        {
          question: "What form of government divides authority between a central national authority and regional provincial states?",
          options: ["Unitary System", "Federation (Federalism)", "Anarchy", "Absolute Monarchy"],
          correctAnswerIndex: 1,
          explanation: "Federalism splits sovereign power geographically between state governments and the unified federal cabinet."
        },
        {
          question: "What is the term for a state constitution allocating separate independent executive, legislative, and judicial domains?",
          options: ["Veto power", "Separation of Powers", "Universal Suffrage", "Referendum"],
          correctAnswerIndex: 1,
          explanation: "Separation of powers maintains check balances so that no one branch can monopolize total legal control."
        },
        {
          question: "Who was the main drafter of the United States Declaration of Independence?",
          options: ["George Washington", "Thomas Jefferson", "Benjamin Franklin", "John Adams"],
          correctAnswerIndex: 1,
          explanation: "Thomas Jefferson was commission-assigned to draft the structural outlines of the Declaration of Independence."
        }
      ]
    }
  ]
};

// Retry mechanism with exponential backoff for resilience against transient failures (e.g. 503/429)
async function generateContentWithRetry(aiClient: any, options: { model: string; contents: string; config: any }, maxRetries = 2, initialDelay = 1000): Promise<any> {
  let attempt = 0;
  let delay = initialDelay;
  while (true) {
    try {
      return await aiClient.models.generateContent(options);
    } catch (error: any) {
      attempt++;
      const isTransient = 
        error?.status === 503 || 
        error?.code === 503 || 
        error?.status === 429 || 
        error?.code === 429 ||
        String(error).includes("503") || 
        String(error).includes("UNAVAILABLE") ||
        String(error).includes("overloaded");
      
      if (isTransient && attempt <= maxRetries) {
        console.warn(`[Gemini API Retry] Warning: 503/429 received on attempt ${attempt}. Retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay *= 2;
        continue;
      }
      throw error;
    }
  }
}

// API Route: Dynamic AI Grade 9 Quest Generator (Server API Key Proxy)
app.post("/api/quests/generate", async (req, res) => {
  const { subject, topic } = req.body;
  const cleanSubject = (subject || "math").toLowerCase();
  const desiredTopic = topic || "general grade 9 curriculum concepts";

  try {
    if (!ai) {
      console.log(`[Proxy AI Offline] Using high-fidelity fallback catalog for subject: ${cleanSubject}`);
      const fallbacks = LOCAL_CURRICULUM[cleanSubject] || LOCAL_CURRICULUM.math;
      const gameQuest = {
        ...fallbacks[Math.floor(Math.random() * fallbacks.length)],
        id: `local_q_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        source: "local"
      };
      return res.json(gameQuest);
    }

    console.log(`[Requesting AI Quest] Subject: ${cleanSubject}, Topic: ${desiredTopic}`);

    const promptMessage = `
      Create a fully gamified role-playing-themed educational review quest for Grade 9 students.
      The subject is "${cleanSubject}" and the specific target study area or topic is "${desiredTopic}".
      
      Requirements:
      1. Tailor all questions to the standard high school Grade 9 level in ${cleanSubject}.
      2. Frame it as an RPG adventure battle. For example, give it an active, exciting title like "The Linear Equational Realm" or "Cellular Alchemy".
      3. Supply 5 multi-choice questions of high educational quality.
      4. For each question, provide exactly 4 options. Include the index of the correct answer (0-3).
      5. Include a comforting, clear step-by-step 'explanation' for when the student gets it wrong.
      6. Return a coherent difficulty rating ("Easy", "Medium", "Hard") and RPG reward calculations of standard level XP and coins.
    `;

    // Construct response options with retry logic enabled
    const response = await generateContentWithRetry(ai, {
      model: "gemini-3.5-flash",
      contents: promptMessage,
      config: {
        systemInstruction: "You are an expert curriculum developer specializing in secondary school Grade 9 pedagogy and interactive RPG learning designs. You strictly output neat, syntactically-valid JSON objects complying with standard schemas.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "Exciting adventure title of the learning quest" },
            topic: { type: Type.STRING, description: "Academic curriculum study topic title" },
            description: { type: Type.STRING, description: "Short introductory RPG flavor text introducing the quest goal" },
            difficulty: { type: Type.STRING, description: "Easy, Medium, or Hard difficulty classification" },
            rewardCoins: { type: Type.INTEGER, description: "RPG gold coins reward (e.g. 15 to 40)" },
            rewardXP: { type: Type.INTEGER, description: "Quest experience points reward (e.g. 50 to 120)" },
            challenges: {
              type: Type.ARRAY,
              description: "List of 5 quiz challenges",
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING, description: "The quiz question geared for Grade 9" },
                  options: {
                    type: Type.ARRAY,
                    description: "Exactly 4 multiple choice options",
                    items: { type: Type.STRING }
                  },
                  correctAnswerIndex: { type: Type.INTEGER, description: "Correct option index from 0 to 3" },
                  explanation: { type: Type.STRING, description: "Step-by-step therapeutic explanation of the concepts" }
                },
                required: ["question", "options", "correctAnswerIndex", "explanation"]
              }
            }
          },
          required: ["title", "topic", "description", "difficulty", "rewardCoins", "rewardXP", "challenges"]
        }
      }
    });

    const parsedData = JSON.parse(response.text || "{}");
    const gameQuest = {
      ...parsedData,
      id: `ai_q_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      subject: cleanSubject,
      source: "gemini"
    };

    res.json(gameQuest);
  } catch (error) {
    console.error("Gemini Generation Exception (after retries or during runtime):", error);
    // Graceful fallback to server curriculum with "fallback" source tag
    const fallbacks = LOCAL_CURRICULUM[cleanSubject] || LOCAL_CURRICULUM.math;
    const gameQuest = {
      ...fallbacks[Math.floor(Math.random() * fallbacks.length)],
      id: `fallback_q_${Date.now()}`,
      subject: cleanSubject,
      source: "fallback"
    };
    res.json(gameQuest);
  }
});

// Setup development & production static routing environments (Vite Middleware Setup)
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // production static directory setup
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Grade 9 Fullstack Learning Quest server active at http://localhost:${PORT}`);
  });
}

startServer();
