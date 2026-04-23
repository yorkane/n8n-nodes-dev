/**
 * Shared constants and configurations for all Midscene n8n nodes.
 * Modify environment variable defaults HERE to apply across all nodes.
 */

/** Default environment variables for Midscene AI model configuration */
export const DEFAULT_ENV_TEXT = `
# OPENAI_BASE_URL="http://10.252.25.235:8001/v1"
OPENAI_BASE_URL=https://vllm235-1.ai-t.wtvdev.com/v1
OPENAI_API_KEY=123
MIDSCENE_MODEL_NAME=qwen3-vl
MIDSCENE_MODEL_FAMILY=qwen3.6
MIDSCENE_REPLANNING_CYCLE_LIMIT=3
MIDSCENE_MODEL_REASONING_EFFORT=medium
MIDSCENE_MODEL_REASONING_ENABLED="false"
#MIDSCENE_MODEL_NAME="glm-5v-turbo"
`;

/** Description text for the envText parameter */
export const ENV_TEXT_DESCRIPTION =
	'.env format environment variables for Midscene AI model. MIDSCENE_USE_QWEN3_VL=true is required for Qwen-VL models.';

/** Default AI context hint */
export const DEFAULT_AI_CONTEXT =
	'If asked whether to save the password, click "Do Not Save" uniformly';
