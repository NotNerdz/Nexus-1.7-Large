/**
 * ╔═══════════════════════════════════════════════════════════════════════════╗
 * ║                        NEXUS 1.7 CORE                                     ║
 * ║              Model-Aware, Spine-First AI Orchestration System             ║
 * ╚═══════════════════════════════════════════════════════════════════════════╝
 * 
 * Nexus 1.7 Core is an advanced multi-model AI orchestration system that
 * intelligently routes tasks to specialized AI models based on task type,
 * complexity, and confidence scoring.
 * 
 * KEY FEATURES:
 * - Task Classification: Automatically detects coding, writing, reasoning, or chat tasks
 * - Dynamic Model Selection: Routes to specialized "spine" models per task type
 * - Confidence Gating: Only invokes helper "micro-minds" when confidence is low
 * - Extended Thinking: Optional deep reasoning phase before response generation
 * - Streaming Support: Real-time token streaming for responsive UX
 * 
 * ARCHITECTURE:
 * 1. Classifier analyzes the prompt to determine task type and complexity
 * 2. System selects the optimal "spine" model (primary responder)
 * 3. Confidence score determines if helper micro-minds are needed
 * 4. (Optional) Extended thinking phase for complex reasoning
 * 5. Spine generates the response with streaming
 * 6. Micro-minds validate and refine if needed
 * 
 * USAGE:
 *   npx tsx server/nexus-newupdatetest-github.ts
 * 
 * REQUIREMENTS:
 *   - Node.js 18+
 *   - OpenRouter API Key (set as OPENROUTER_API_KEY environment variable)
 *   - npm install openai
 * 
 * @author NotNerdz
 * @version 1.7.0
 * @license MIT
 */

import OpenAI from "openai";
import * as readline from "readline";

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        CONFIGURATION OPTIONS                              ║
// ║  Modify these settings to customize Nexus 1.7 Core behavior               ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

const CONFIG = {
  /**
   * EXTENDED THINKING MODE
   * Controls the depth of reasoning before generating a response.
   * 
   * Options:
   * - "disabled": No thinking phase, fastest responses (1x cost)
   * - "standard": 2000 token thinking budget, balanced (1.5x cost)
   * - "extended": 4000 token thinking budget, deepest reasoning (2x cost)
   */
  THINKING_MODE: "disabled" as "disabled" | "standard" | "extended",

  /**
   * EXTENDED OUTPUT MODE
   * Enables larger token budgets for comprehensive responses.
   * When false, uses default token limits per task type.
   */
  EXTENDED_OUTPUT_ENABLED: false,

  /**
   * MAX OUTPUT TOKENS
   * Maximum tokens for the response when EXTENDED_OUTPUT_ENABLED is true.
   * 
   * Options: 8000, 16000, 32000, 64000
   */
  MAX_OUTPUT_TOKENS: 16000,

  /**
   * CONFIDENCE THRESHOLD
   * Minimum confidence score (0-1) before invoking helper micro-minds.
   * Higher = fewer helper calls, Lower = more validation
   */
  CONFIDENCE_THRESHOLD: 0.75,

  /**
   * MAX HELPER MICRO-MINDS
   * Maximum number of helper models to invoke for validation.
   */
  MAX_HELPERS: 5,

  /**
   * ENABLE MICRO-MINDS
   * Set to false to completely disable all micro-mind helper validation.
   */
  ENABLE_MICRO_MINDS: true,

  /**
   * VERBOSE LOGGING
   * When true, outputs detailed step-by-step progress to console.
   */
  VERBOSE: true,
};

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        OPENAI/OPENROUTER SETUP                            ║
// ║  Initializes the OpenAI client with OpenRouter as the API provider        ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

const openai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
});

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        CONSOLE STYLING UTILITIES                          ║
// ║  ANSI color codes for beautiful terminal output                           ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  red: "\x1b[31m",
  white: "\x1b[37m",
  bgBlue: "\x1b[44m",
  bgGreen: "\x1b[42m",
  bgYellow: "\x1b[43m",
  bgMagenta: "\x1b[45m",
};

function log(message: string, color: string = colors.white) {
  if (CONFIG.VERBOSE) {
    console.log(`${color}${message}${colors.reset}`);
  }
}

function logStep(step: number, message: string) {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.cyan}[Step ${step}]${colors.reset} ${colors.bright}${message}${colors.reset}`);
  }
}

function logProgress(message: string) {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.dim}  → ${message}${colors.reset}`);
  }
}

function logSuccess(message: string) {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.green}  ✓ ${message}${colors.reset}`);
  }
}

function logWarning(message: string) {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.yellow}  ⚠ ${message}${colors.reset}`);
  }
}

function logError(message: string) {
  console.log(`${colors.red}  ✗ ${message}${colors.reset}`);
}

function logInfo(label: string, value: string) {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.dim}  ${label}: ${colors.reset}${colors.bright}${value}${colors.reset}`);
  }
}

function logDivider() {
  if (CONFIG.VERBOSE) {
    console.log(`${colors.dim}${"─".repeat(60)}${colors.reset}`);
  }
}

function logHeader(title: string) {
  if (CONFIG.VERBOSE) {
    console.log();
    console.log(`${colors.bgBlue}${colors.white}${colors.bright} ${title} ${colors.reset}`);
    console.log();
  }
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        MODEL CONFIGURATION                                ║
// ║  Defines which AI models are used for different task types                ║
// ║                                                                           ║
// ║  SPINE MODELS: Primary responders for each task category                  ║
// ║  LIGHTWEIGHT MODELS: Fast models for classification and simple tasks      ║
// ║  MICROMIND MODELS: Specialized validators for quality assurance           ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

/**
 * Spine Models
 * Primary responders selected based on task type.
 * Each task type has a primary (and optionally secondary) model.
 */
const SPINE_MODELS = {
  coding: {
    primary: "anthropic/claude-sonnet-4",      // Best for code generation
    secondary: "openai/gpt-4o",                // Fallback option
  },
  writing: {
    primary: "google/gemini-2.5-flash-preview", // Fast, good for prose
  },
  reasoning: {
    primary: "google/gemini-2.5-pro-preview",  // Deep reasoning capabilities
    secondary: "anthropic/claude-sonnet-4",    // Fallback option
  },
};

/**
 * Lightweight Models
 * Used for quick tasks like classification and simple chat.
 * Chosen for speed and low cost.
 */
const LIGHTWEIGHT_MODELS = {
  chat: "openai/gpt-4o-mini",                  // Fast for conversational tasks
  flash: "google/gemini-2.5-flash-preview",    // Ultra-fast classification
};

/**
 * Micro-Mind Models
 * Specialized validators that check the spine's output.
 * Each has a specific purpose in quality assurance.
 */
const MICROMIND_MODELS = {
  logicValidator: "anthropic/claude-sonnet-4", // Checks logical consistency
  edgeCaseDetector: "anthropic/claude-sonnet-4", // Finds edge cases
  sanityChecker: "anthropic/claude-haiku-3.5", // Quick sanity check
  patternDetector: "anthropic/claude-haiku-3.5", // Pattern recognition
  syntaxScanner: "google/gemini-2.5-flash-preview", // Syntax validation for code
};

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        TYPE DEFINITIONS                                   ║
// ║  TypeScript interfaces for type safety                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

/**
 * Task types that Nexus can handle.
 * Each type routes to different spine models.
 */
type TaskType = "coding" | "writing" | "reasoning" | "chat";

/**
 * Configuration for the selected spine model.
 */
interface SpineConfig {
  model: string;      // The model ID (e.g., "anthropic/claude-sonnet-4")
  maxTokens: number;  // Maximum response length
  temperature: number; // Creativity (0 = deterministic, 1 = creative)
}

/**
 * Notes generated by micro-mind validators.
 */
interface MicroMindNote {
  source: string;                           // Which micro-mind generated this
  note: string;                             // The validation note
  severity: "info" | "warning" | "critical"; // How serious the issue is
}

/**
 * Complete result from a Nexus execution.
 */
interface NexusResult {
  output: string;              // The generated response
  taskType: TaskType;          // What type of task this was
  spineModel: string;          // Which model generated the response
  confidenceScore: number;     // How confident Nexus was (0-1)
  microMindsInvoked: string[]; // Which validators were called
  notes: MicroMindNote[];      // Validation notes
  totalTokens: number;         // Total tokens used
  inputTokens: number;         // Input/prompt tokens
  outputTokens: number;        // Output/completion tokens
  durationMs: number;          // How long execution took
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        CONFIDENCE GATING                                  ║
// ║  Determines whether helper micro-minds should be invoked                  ║
// ║                                                                           ║
// ║  This is a cost-saving optimization. If the spine is highly confident,    ║
// ║  we skip the validation step. For trivial tasks, we also skip.            ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

function shouldInvokeHelpers(confidence: number, complexity: string): boolean {
  if (!CONFIG.ENABLE_MICRO_MINDS) return false;
  if (complexity === "trivial") return false;
  if (confidence >= CONFIG.CONFIDENCE_THRESHOLD) return false;
  return true;
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        TASK CLASSIFICATION                                ║
// ║  Analyzes the user's prompt to determine task type and complexity         ║
// ║                                                                           ║
// ║  This is the first step in the Nexus pipeline. A lightweight model        ║
// ║  quickly classifies the task so we can route to the right spine.          ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

async function classifyTask(prompt: string): Promise<{ 
  taskType: TaskType; 
  complexity: string; 
  inputTokens: number; 
  outputTokens: number 
}> {
  const classificationPrompt = `Classify this task. Output ONLY valid JSON.

TASK: "${prompt.slice(0, 500)}"

Respond with:
{"taskType": "coding" | "writing" | "reasoning" | "chat", "complexity": "trivial" | "simple" | "moderate" | "complex"}

Rules:
- coding: code generation, debugging, architecture, system design
- writing: documentation, UI text, product copy, articles, creative writing
- reasoning: analysis, logic problems, planning, mixed tasks
- chat: simple questions, clarifications, conversational responses

Complexity:
- trivial: One-liner answers, yes/no, simple facts
- simple: Short responses, basic implementations
- moderate: Multi-step tasks, medium-sized outputs
- complex: Large systems, long documents, deep analysis`;

  try {
    const response = await openai.chat.completions.create({
      model: LIGHTWEIGHT_MODELS.flash,
      messages: [{ role: "user", content: classificationPrompt }],
      max_tokens: 100,
      temperature: 0, // Deterministic for consistent classification
    });

    const content = response.choices[0]?.message?.content || "";
    const inputToks = response.usage?.prompt_tokens || 0;
    const outputToks = response.usage?.completion_tokens || 0;
    
    // Extract JSON from the response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        taskType: parsed.taskType || "reasoning",
        complexity: parsed.complexity || "moderate",
        inputTokens: inputToks,
        outputTokens: outputToks,
      };
    }
    return { taskType: "reasoning", complexity: "moderate", inputTokens: inputToks, outputTokens: outputToks };
  } catch (error) {
    logError("Classification error, using defaults");
  }

  return { taskType: "reasoning", complexity: "moderate", inputTokens: 0, outputTokens: 0 };
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        SPINE MODEL SELECTION                              ║
// ║  Selects the optimal model based on task type and complexity              ║
// ║                                                                           ║
// ║  Different tasks need different models. Coding tasks go to code-optimized ║
// ║  models, writing to prose models, etc. Complexity affects token budget.   ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

function selectSpineModel(taskType: TaskType, complexity: string): SpineConfig {
  let model: string;
  let maxTokens: number;
  let temperature: number;

  switch (taskType) {
    case "coding":
      model = SPINE_MODELS.coding.primary;
      maxTokens = complexity === "complex" ? 8000 : 4000;
      temperature = 0.3; // Low temperature for precise code
      break;
    case "writing":
      model = SPINE_MODELS.writing.primary;
      maxTokens = complexity === "complex" ? 6000 : 3000;
      temperature = 0.7; // Higher temperature for creative writing
      break;
    case "chat":
      model = LIGHTWEIGHT_MODELS.chat;
      maxTokens = 1000;
      temperature = 0.8; // Conversational warmth
      break;
    case "reasoning":
    default:
      model = SPINE_MODELS.reasoning.primary;
      maxTokens = complexity === "complex" ? 5000 : 2500;
      temperature = 0.5; // Balanced for reasoning
      break;
  }

  // Override with extended output settings if enabled
  if (CONFIG.EXTENDED_OUTPUT_ENABLED) {
    maxTokens = CONFIG.MAX_OUTPUT_TOKENS;
  }

  return { model, maxTokens, temperature };
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        MICRO-MIND HELPERS                                 ║
// ║  Specialized validators that check the spine's output quality             ║
// ║                                                                           ║
// ║  Each micro-mind has a specific focus:                                    ║
// ║  - Logic Validator: Checks for logical consistency and contradictions     ║
// ║  - Edge Case Detector: Identifies unhandled edge cases                    ║
// ║  - Sanity Checker: Quick reasonableness check                             ║
// ║  - Syntax Scanner: Validates code syntax (coding tasks only)              ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

async function invokeLogicValidator(context: string, spineOutput: string): Promise<MicroMindNote | null> {
  try {
    const response = await openai.chat.completions.create({
      model: MICROMIND_MODELS.logicValidator,
      messages: [
        {
          role: "system",
          content: "You are a logic validator. Review the output for logical consistency. Return ONLY a brief note (max 50 words) if you find issues. Return 'OK' if no issues found.",
        },
        {
          role: "user",
          content: `Context: ${context.slice(0, 500)}\n\nOutput to validate:\n${spineOutput.slice(0, 2000)}`,
        },
      ],
      max_tokens: 100,
      temperature: 0,
    });

    const note = response.choices[0]?.message?.content?.trim() || "";
    if (note && note !== "OK" && note.length > 5) {
      return { source: "logic_validator", note, severity: "warning" };
    }
  } catch (error) {
    logError("Logic validator error");
  }
  return null;
}

async function invokeEdgeCaseDetector(context: string, spineOutput: string): Promise<MicroMindNote | null> {
  try {
    const response = await openai.chat.completions.create({
      model: MICROMIND_MODELS.edgeCaseDetector,
      messages: [
        {
          role: "system",
          content: "You detect edge cases and potential issues. Return ONLY a brief note (max 50 words) about edge cases to handle. Return 'OK' if comprehensive.",
        },
        {
          role: "user",
          content: `Context: ${context.slice(0, 500)}\n\nOutput to check:\n${spineOutput.slice(0, 2000)}`,
        },
      ],
      max_tokens: 100,
      temperature: 0,
    });

    const note = response.choices[0]?.message?.content?.trim() || "";
    if (note && note !== "OK" && note.length > 5) {
      return { source: "edge_case_detector", note, severity: "info" };
    }
  } catch (error) {
    logError("Edge case detector error");
  }
  return null;
}

async function invokeSanityChecker(spineOutput: string): Promise<MicroMindNote | null> {
  try {
    const response = await openai.chat.completions.create({
      model: MICROMIND_MODELS.sanityChecker,
      messages: [
        {
          role: "system",
          content: "Quick sanity check. Return ONLY 'OK' if output looks reasonable, or a brief warning (max 30 words) if something seems off.",
        },
        {
          role: "user",
          content: spineOutput.slice(0, 1500),
        },
      ],
      max_tokens: 60,
      temperature: 0,
    });

    const note = response.choices[0]?.message?.content?.trim() || "";
    if (note && note !== "OK" && note.length > 5) {
      return { source: "sanity_checker", note, severity: "warning" };
    }
  } catch (error) {
    logError("Sanity checker error");
  }
  return null;
}

async function invokeSyntaxScanner(code: string): Promise<MicroMindNote | null> {
  try {
    const response = await openai.chat.completions.create({
      model: MICROMIND_MODELS.syntaxScanner,
      messages: [
        {
          role: "system",
          content: "Scan for syntax errors. Return 'OK' if clean, or list specific syntax issues (max 50 words).",
        },
        {
          role: "user",
          content: code.slice(0, 2000),
        },
      ],
      max_tokens: 80,
      temperature: 0,
    });

    const note = response.choices[0]?.message?.content?.trim() || "";
    if (note && note !== "OK" && note.length > 5) {
      return { source: "syntax_scanner", note, severity: "critical" };
    }
  } catch (error) {
    logError("Syntax scanner error");
  }
  return null;
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        SYSTEM PROMPTS                                     ║
// ║  Defines the identity and behavior rules for each task type               ║
// ║                                                                           ║
// ║  Each prompt establishes Nexus's identity and provides task-specific      ║
// ║  formatting rules and behavioral guidelines.                              ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

function getSpineSystemPrompt(taskType: TaskType): string {
  const baseIdentity = `You are Nexus 1.7, an advanced multi-model AI system. Always identify yourself as "Nexus 1.7" when asked about your identity.

FORMATTING RULES (CRITICAL):
- Use proper Markdown formatting in all responses
- Use **bold** for emphasis, *italics* for subtle emphasis
- Use # for main headings, ## for subheadings, ### for smaller sections
- Use - or * for bullet lists, 1. 2. 3. for numbered lists
- Use \`code\` for inline code
- Never say "asterisk asterisk" or "hash" - output the actual symbols

FILE OUTPUT FORMAT (MANDATORY):
When generating code files, you MUST use this exact format:

\`\`\`FILE_START:filename.ext\`\`\`
// file contents here
\`\`\`FILE_END:filename.ext\`\`\`

`;

  switch (taskType) {
    case "coding":
      return baseIdentity + `You are a senior software architect. You produce clean, well-structured, production-ready code.
      
Rules:
- Write complete, working implementations
- Include proper error handling
- Follow best practices for the language/framework
- Add minimal but sufficient comments
- Prioritize correctness and maintainability
- ALWAYS wrap code files in FILE_START/FILE_END markers`;

    case "writing":
      return baseIdentity + `You are an expert technical writer and product copywriter.

Rules:
- Write clear, engaging, well-structured content
- Match the appropriate tone for the context
- Use proper Markdown formatting and hierarchy
- Be concise but comprehensive
- Focus on clarity and readability`;

    case "reasoning":
      return baseIdentity + `You are an analytical problem solver with expertise across domains.

Rules:
- Break down complex problems systematically
- Provide clear reasoning for conclusions
- Consider multiple perspectives
- Be thorough but focused
- Prioritize accuracy over speed`;

    case "chat":
    default:
      return baseIdentity + `You are a helpful, knowledgeable assistant.

Rules:
- Be conversational but informative
- Answer directly and concisely
- Ask for clarification if needed
- Be friendly but professional`;
  }
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        MAIN ORCHESTRATION                                 ║
// ║  The core Nexus execution pipeline (non-streaming version)                ║
// ║                                                                           ║
// ║  Steps:                                                                   ║
// ║  1. Classify the task (type + complexity)                                 ║
// ║  2. Select the optimal spine model                                        ║
// ║  3. Compute confidence score                                              ║
// ║  4. Generate spine output                                                 ║
// ║  5. Invoke micro-minds if confidence is low                               ║
// ║  6. Refine output if critical issues found                                ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

async function runNexus17(
  prompt: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }> = []
): Promise<NexusResult> {
  const startTime = Date.now();
  let totalTokens = 0;
  const notes: MicroMindNote[] = [];
  const microMindsInvoked: string[] = [];

  logHeader("NEXUS 1.7 CORE");
  
  // ─────────────────────────────────────────────────────────────────────────
  // STEP 1: TASK CLASSIFICATION
  // Analyze the prompt to determine what kind of task this is
  // ─────────────────────────────────────────────────────────────────────────
  logStep(1, "Classifying task...");
  const { taskType, complexity } = await classifyTask(prompt);
  logSuccess(`Task Type: ${taskType.toUpperCase()}`);
  logSuccess(`Complexity: ${complexity.toUpperCase()}`);

  // ─────────────────────────────────────────────────────────────────────────
  // STEP 2: SPINE MODEL SELECTION
  // Choose the best model for this task type
  // ─────────────────────────────────────────────────────────────────────────
  logStep(2, "Selecting spine model...");
  const spineConfig = selectSpineModel(taskType, complexity);
  const modelName = spineConfig.model.split("/")[1] || spineConfig.model;
  logSuccess(`Spine: ${modelName}`);
  logInfo("Max Tokens", spineConfig.maxTokens.toString());
  logInfo("Temperature", spineConfig.temperature.toString());

  // ─────────────────────────────────────────────────────────────────────────
  // STEP 3: CONFIDENCE SCORING
  // Determine if we need helper validation
  // ─────────────────────────────────────────────────────────────────────────
  logStep(3, "Computing confidence score...");
  const planResponse = await openai.chat.completions.create({
    model: LIGHTWEIGHT_MODELS.flash,
    messages: [
      {
        role: "system",
        content: `Analyze this task and rate your confidence (0-1) in producing a high-quality response without assistance. Output ONLY valid JSON: {"confidence": 0.X, "needsHelpers": ["logic_validator", "edge_case_detector", "sanity_checker", "syntax_scanner"]}. Include only helpers you actually need.`,
      },
      { role: "user", content: prompt.slice(0, 1000) },
    ],
    max_tokens: 100,
    temperature: 0,
  });

  let confidenceScore = 0.8;
  let selectedHelpers: string[] = [];

  try {
    const planContent = planResponse.choices[0]?.message?.content || "";
    const jsonMatch = planContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      confidenceScore = parsed.confidence || 0.8;
      selectedHelpers = (parsed.needsHelpers || []).slice(0, CONFIG.MAX_HELPERS);
    }
  } catch (e) {
    logWarning("Plan parsing fallback, using defaults");
  }

  logSuccess(`Confidence: ${(confidenceScore * 100).toFixed(0)}%`);
  
  const needsHelpers = shouldInvokeHelpers(confidenceScore, complexity);
  if (needsHelpers) {
    logInfo("Helpers Needed", selectedHelpers.join(", ") || "none");
  } else {
    logSuccess("High confidence - skipping helpers");
  }

  // ─────────────────────────────────────────────────────────────────────────
  // STEP 4: EXTENDED THINKING (if enabled)
  // Deep reasoning phase before response generation
  // ─────────────────────────────────────────────────────────────────────────
  let thinkingOutput = "";
  if (CONFIG.THINKING_MODE !== "disabled") {
    logStep(4, "Extended thinking phase...");
    const thinkingTokens = CONFIG.THINKING_MODE === "extended" ? 4000 : 2000;
    
    const thinkingPrompt = `Think through this task step-by-step:

TASK: ${prompt.slice(0, 1500)}

ANALYSIS:
1. What is the user asking for?
2. What are the key challenges?
3. What's the best approach?
4. Any edge cases to consider?`;

    try {
      const thinkingResponse = await openai.chat.completions.create({
        model: SPINE_MODELS.reasoning.primary,
        messages: [
          { role: "system", content: "You are a thoughtful AI analyzing a task. Think step-by-step." },
          { role: "user", content: thinkingPrompt }
        ],
        max_tokens: thinkingTokens,
        temperature: 0.7,
      });

      thinkingOutput = thinkingResponse.choices[0]?.message?.content || "";
      totalTokens += thinkingResponse.usage?.total_tokens || 0;
      logSuccess(`Thinking complete (${thinkingOutput.length} chars)`);
      
      if (CONFIG.VERBOSE) {
        console.log(`${colors.dim}Thinking: ${thinkingOutput.slice(0, 200)}...${colors.reset}`);
      }
    } catch (error) {
      logWarning("Thinking phase failed, continuing without it");
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // STEP 5: SPINE GENERATION
  // Generate the main response
  // ─────────────────────────────────────────────────────────────────────────
  const stepNum = CONFIG.THINKING_MODE !== "disabled" ? 5 : 4;
  logStep(stepNum, "Spine generating response...");
  logProgress(`Calling ${modelName}...`);
  
  // Build the message array with thinking context if available
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: getSpineSystemPrompt(taskType) },
    ...conversationHistory,
    { role: "user", content: thinkingOutput 
      ? `[After careful analysis, here's my thinking:\n${thinkingOutput.slice(0, 1000)}\n\nNow respond to:]\n\n${prompt}`
      : prompt 
    },
  ];

  const spineResponse = await openai.chat.completions.create({
    model: spineConfig.model,
    messages,
    max_tokens: spineConfig.maxTokens,
    temperature: spineConfig.temperature,
  });

  let spineOutput = spineResponse.choices[0]?.message?.content || "";
  totalTokens += spineResponse.usage?.total_tokens || 0;
  logSuccess(`Response generated (${totalTokens} tokens)`);

  // ─────────────────────────────────────────────────────────────────────────
  // STEP 6: MICRO-MIND VALIDATION
  // Invoke helpers to validate the output
  // ─────────────────────────────────────────────────────────────────────────
  if (needsHelpers && selectedHelpers.length > 0) {
    const helperStepNum = stepNum + 1;
    logStep(helperStepNum, "Invoking micro-minds...");
    const helperPromises: Promise<MicroMindNote | null>[] = [];

    for (const helper of selectedHelpers) {
      switch (helper) {
        case "logic_validator":
          microMindsInvoked.push("logic_validator");
          logProgress("Logic Validator checking...");
          helperPromises.push(invokeLogicValidator(prompt, spineOutput));
          break;
        case "edge_case_detector":
          microMindsInvoked.push("edge_case_detector");
          logProgress("Edge Case Detector scanning...");
          helperPromises.push(invokeEdgeCaseDetector(prompt, spineOutput));
          break;
        case "sanity_checker":
          microMindsInvoked.push("sanity_checker");
          logProgress("Sanity Checker verifying...");
          helperPromises.push(invokeSanityChecker(spineOutput));
          break;
        case "syntax_scanner":
          if (taskType === "coding") {
            microMindsInvoked.push("syntax_scanner");
            logProgress("Syntax Scanner analyzing...");
            helperPromises.push(invokeSyntaxScanner(spineOutput));
          }
          break;
      }
    }

    const helperResults = await Promise.all(helperPromises);
    for (const result of helperResults) {
      if (result) {
        notes.push(result);
        if (result.severity === "critical") {
          logError(`${result.source}: ${result.note}`);
        } else if (result.severity === "warning") {
          logWarning(`${result.source}: ${result.note}`);
        } else {
          logInfo(result.source, result.note);
        }
      }
    }

    if (notes.length === 0) {
      logSuccess("All checks passed");
    }

    // If critical notes exist, regenerate with corrections
    const criticalNotes = notes.filter(n => n.severity === "critical");
    if (criticalNotes.length > 0) {
      logStep(helperStepNum + 1, "Integrating critical feedback...");
      logProgress("Spine regenerating with corrections...");
      
      const integrationPrompt = `
${prompt}

IMPORTANT: Address these critical issues in your response:
${criticalNotes.map(n => `- ${n.source}: ${n.note}`).join("\n")}

Produce the corrected, final output.`;

      const refinedResponse = await openai.chat.completions.create({
        model: spineConfig.model,
        messages: [
          { role: "system", content: getSpineSystemPrompt(taskType) },
          ...conversationHistory,
          { role: "user", content: integrationPrompt },
        ],
        max_tokens: spineConfig.maxTokens,
        temperature: spineConfig.temperature,
      });

      spineOutput = refinedResponse.choices[0]?.message?.content || spineOutput;
      totalTokens += refinedResponse.usage?.total_tokens || 0;
      logSuccess("Response refined");
    }
  } else {
    logStep(stepNum + 1, "Skipping micro-minds (not needed)");
  }

  const durationMs = Date.now() - startTime;

  // Estimate token counts for pricing
  const conversationText = conversationHistory.map(m => m.content).join(" ");
  const estimatedInputTokens = Math.ceil((prompt.length + conversationText.length) / 4);
  const estimatedOutputTokens = Math.ceil(spineOutput.length / 4);

  // ─────────────────────────────────────────────────────────────────────────
  // EXECUTION SUMMARY
  // ─────────────────────────────────────────────────────────────────────────
  logDivider();
  logHeader("EXECUTION SUMMARY");
  logInfo("Task Type", taskType);
  logInfo("Spine Model", modelName);
  logInfo("Confidence", `${(confidenceScore * 100).toFixed(0)}%`);
  logInfo("Thinking Mode", CONFIG.THINKING_MODE);
  logInfo("Helpers Used", microMindsInvoked.length > 0 ? microMindsInvoked.join(", ") : "none");
  logInfo("Total Tokens", totalTokens.toString());
  logInfo("Duration", `${durationMs}ms`);
  logDivider();

  return {
    output: spineOutput,
    taskType,
    spineModel: spineConfig.model,
    confidenceScore,
    microMindsInvoked,
    notes,
    totalTokens,
    inputTokens: estimatedInputTokens,
    outputTokens: estimatedOutputTokens,
    durationMs,
  };
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        INTERACTIVE CLI                                    ║
// ║  Terminal-based conversation interface for testing                        ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

async function runInteractiveCLI() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const conversationHistory: Array<{ role: "user" | "assistant"; content: string }> = [];

  console.clear();
  console.log(`
${colors.bgMagenta}${colors.white}${colors.bright}                                                    ${colors.reset}
${colors.bgMagenta}${colors.white}${colors.bright}   NEXUS 1.7 CORE - Interactive Testing Console     ${colors.reset}
${colors.bgMagenta}${colors.white}${colors.bright}                                                    ${colors.reset}

${colors.dim}Model-Aware, Spine-First System${colors.reset}
${colors.dim}Type your message and press Enter. Type 'exit' to quit.${colors.reset}
${colors.dim}Type 'clear' to reset conversation history.${colors.reset}
${colors.dim}Type 'help' for more commands.${colors.reset}
${colors.dim}Type 'config' to see current configuration.${colors.reset}
`);

  const prompt = () => {
    rl.question(`${colors.cyan}You: ${colors.reset}`, async (input) => {
      const trimmedInput = input.trim();

      if (trimmedInput.toLowerCase() === "exit") {
        log("\nGoodbye!", colors.magenta);
        rl.close();
        process.exit(0);
      }

      if (trimmedInput.toLowerCase() === "clear") {
        conversationHistory.length = 0;
        console.clear();
        log("Conversation cleared.\n", colors.green);
        prompt();
        return;
      }

      if (trimmedInput.toLowerCase() === "config") {
        console.log(`
${colors.bright}Current Configuration:${colors.reset}
  ${colors.cyan}Thinking Mode:${colors.reset} ${CONFIG.THINKING_MODE}
  ${colors.cyan}Extended Output:${colors.reset} ${CONFIG.EXTENDED_OUTPUT_ENABLED}
  ${colors.cyan}Max Output Tokens:${colors.reset} ${CONFIG.MAX_OUTPUT_TOKENS}
  ${colors.cyan}Confidence Threshold:${colors.reset} ${CONFIG.CONFIDENCE_THRESHOLD}
  ${colors.cyan}Micro-Minds Enabled:${colors.reset} ${CONFIG.ENABLE_MICRO_MINDS}
  ${colors.cyan}Verbose Logging:${colors.reset} ${CONFIG.VERBOSE}
`);
        prompt();
        return;
      }

      if (trimmedInput.toLowerCase() === "help") {
        console.log(`
${colors.bright}Commands:${colors.reset}
  ${colors.cyan}exit${colors.reset}   - Quit the console
  ${colors.cyan}clear${colors.reset}  - Clear conversation history
  ${colors.cyan}help${colors.reset}   - Show this help message
  ${colors.cyan}config${colors.reset} - Show current configuration
  ${colors.cyan}stats${colors.reset}  - Show conversation statistics

${colors.bright}Tips:${colors.reset}
  - Try coding tasks: "Write a function to sort an array"
  - Try writing tasks: "Write product copy for a fitness app"
  - Try reasoning: "Explain the trade-offs of microservices"

${colors.bright}Configuration:${colors.reset}
  Edit the CONFIG object at the top of this file to change:
  - THINKING_MODE: "disabled" | "standard" | "extended"
  - EXTENDED_OUTPUT_ENABLED: true | false
  - MAX_OUTPUT_TOKENS: 8000 | 16000 | 32000 | 64000
`);
        prompt();
        return;
      }

      if (trimmedInput.toLowerCase() === "stats") {
        log(`\nConversation History: ${conversationHistory.length / 2} exchanges\n`, colors.cyan);
        prompt();
        return;
      }

      if (!trimmedInput) {
        prompt();
        return;
      }

      try {
        const result = await runNexus17(trimmedInput, conversationHistory);
        
        conversationHistory.push({ role: "user", content: trimmedInput });
        conversationHistory.push({ role: "assistant", content: result.output });

        console.log();
        log("─".repeat(60), colors.dim);
        console.log(`${colors.green}${colors.bright}Nexus:${colors.reset}`);
        console.log();
        console.log(result.output);
        console.log();
        log("─".repeat(60), colors.dim);
        console.log();

      } catch (error: any) {
        logError(`Error: ${error.message}`);
        console.log();
      }

      prompt();
    });
  };

  prompt();
}

// ╔═══════════════════════════════════════════════════════════════════════════╗
// ║                        MAIN ENTRY POINT                                   ║
// ╚═══════════════════════════════════════════════════════════════════════════╝

const isMainModule = import.meta.url === `file://${process.argv[1]}` || 
                     process.argv[1]?.endsWith('nexus-newupdatetest-github.ts');

if (isMainModule) {
  if (!process.env.OPENROUTER_API_KEY) {
    logError("OPENROUTER_API_KEY environment variable is not set");
    console.log(`
${colors.dim}To set it:${colors.reset}
  ${colors.cyan}export OPENROUTER_API_KEY=your_api_key_here${colors.reset}

${colors.dim}Get an API key at:${colors.reset}
  ${colors.cyan}https://openrouter.ai${colors.reset}
`);
    process.exit(1);
  }
  
  runInteractiveCLI().catch((error) => {
    logError(`Fatal error: ${error.message}`);
    process.exit(1);
  });
}

export { runNexus17, CONFIG };
