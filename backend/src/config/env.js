require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiApiKeys: [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
    process.env.GEMINI_API_KEY_4,
    process.env.GEMINI_API_KEY_5,
    process.env.GEMINI_API_KEY_6,
    process.env.GEMINI_API_KEY_7,
    process.env.GEMINI_API_KEY_8,
    process.env.GEMINI_API_KEY_9,
    process.env.GEMINI_API_KEY_10,
    process.env.GEMINI_API_KEY_11,
    process.env.GEMINI_API_KEY_12,
    process.env.GEMINI_API_KEY_13,
    process.env.GEMINI_API_KEY_14,
    process.env.GEMINI_API_KEY_15,
  ].filter(Boolean),
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 209715200,
  allowedFileTypes: (process.env.ALLOWED_FILE_TYPES || 'pdf,docx,pptx,txt,md,ipynb,py,js,ts,jsx,tsx,java,c,cpp,h,hpp,go,rs,rb,php,swift,kt,scala,r,html,css,scss,json,xml,csv,yaml,yml,toml,sql,sh').split(','),
  allowedOrigins: [...new Set([...(process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(','), 'https://studyrag.co', 'https://api.studyrag.co'])],
  webhookSecret: process.env.WEBHOOK_SECRET || null,
  resendApiKey: process.env.RESEND_API_KEY || null,
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME,
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY,
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET,
  // Cloudflare R2 (S3-compatible) — primary blob storage for documents + podcast audio
  r2AccountId: process.env.R2_ACCOUNT_ID,
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID,
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  r2Bucket: process.env.R2_BUCKET,
  r2Endpoint: process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : null),
  deepseekApiKey: process.env.DEEPSEEK_API_KEY,
  appBaseUrl: process.env.APP_BASE_URL || 'https://studyrag.co',
  langsmithApiKey: process.env.LANGSMITH_API_KEY || null,
  langsmithProject: process.env.LANGSMITH_PROJECT || 'studyrag',
  nebiusApiKey: process.env.NEBIUS_API_KEY || null,
  nebiusBaseUrl: process.env.NEBIUS_BASE_URL || 'https://api.tokenfactory.nebius.com/v1',
  nebiusModels: {
    fast: process.env.NEBIUS_MODEL_FAST || '',
    agent: process.env.NEBIUS_MODEL_AGENT || '',
    reasoning: process.env.NEBIUS_MODEL_REASONING || '',
    vision: process.env.NEBIUS_MODEL_VISION || '',
  },
  llmProviderChain: (process.env.LLM_PROVIDER_CHAIN || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean),
  // AI usage ledger and caps (Phase 0 of the B2B plan). Unset caps mean "no cap";
  // an explicit 0 blocks everything, which makes AI_MONTHLY_BUDGET_USD=0 a kill switch.
  aiUsdNgnRate: parseFloat(process.env.AI_USD_NGN_RATE) || 1400,
  aiMonthlyBudgetUsd: numOrNull(process.env.AI_MONTHLY_BUDGET_USD),
  aiUserMonthlyCapUsd: numOrNull(process.env.AI_USER_MONTHLY_CAP_USD),
  // JSON map of model-name prefix -> { in, cached, out } USD per 1M tokens (overrides defaults).
  aiPriceOverrides: process.env.AI_PRICE_JSON || '',
  usageLedgerEnabled: process.env.USAGE_LEDGER_ENABLED !== 'false',
  // Secret that derives the server-held password behind teacher-created student
  // (username + PIN) accounts. Required before creating students; never change it
  // afterwards or those students cannot sign in.
  studentAuthSecret: process.env.STUDENT_AUTH_SECRET || '',
};

function numOrNull(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

console.log(`[Config] Environment: ${config.nodeEnv}`);
if (process.env.PORT) {
  console.log(`[Config] Using platform-assigned port: ${process.env.PORT}`);
} else {
  console.log(`[Config] No PORT environment variable found, defaulting to: 5000`);
}

module.exports = config;
