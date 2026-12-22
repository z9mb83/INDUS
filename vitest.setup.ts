// Tests never call the real Claude API: the key saved for this Windows user would spend real credit.
process.env.ANTHROPIC_API_KEY = '';
