# HASS AI Assistant

Local and Cloud AI Assistant with full Home Assistant access — manage automations, entities, dashboards, and more via natural language.

## Configuration

### Default Provider

Select the AI provider to use by default.

Supported providers:
- `anthropic` (Claude)
- `openai` (GPT models)
- `llama-cpp` (local llama.cpp or other OpenAI-compatible server, see below)
- `ollama` (local Ollama server, see below)
- `google` (Gemini)
- `openrouter` (OpenRouter API)
- `groq` (Groq API)
- `xai` (Grok)
- `mistral` (Mistral API)
- `cerebras` (Cerebras API)
- `huggingface` (Hugging Face API)
- `github-copilot` (Copilot API)
- `amazon-bedrock` (AWS Bedrock)
- `azure-openai-responses` (Azure OpenAI)
- `opencode-zen` (OpenCode Zen API)
- `opencode-go` (OpenCode Go API)
- `minimax` (MiniMax API)
- `omniroute` (Omniroute API)

### Default Model

Optionally set a default model. Accepts any model pattern or ID supported by Pi, for example:

- `anthropic/claude-sonnet-4-20250514`
- `openai/gpt-4o`
- `Qwen3.6-35B-A3B-UD-Q5_K_M`
- `google/gemini-2.5-pro`
- `*sonnet*` (fuzzy match)

The default is `gpt-6.1-sol` (matches the default `openai` provider). If you change the provider, change the model too.

If left empty, the **Default Provider** setting is ignored and Pi starts with the model last selected in Pi (via `/model`). Pi requires a model whenever a provider is set, so set both to pin a specific provider.

### Local LLM (llama.cpp)
To use a local `llama.cpp` server (e.g. running on your network or host):
1. Select `llama-cpp` as the **Default Provider**.
2. Put your llama.cpp base URL (e.g., `http://192.168.68.50:8080/v1`) into the **openai_api_base** field.
3. Put your active model name (e.g., `Qwen3.6-35B-A3B-UD-Q5_K_M`) into the **Default Model** field.

The add-on reads the server's context size (`n_ctx` from `/props`) at startup, so the agent compacts the conversation before it outgrows the model. The add-on log shows the models and context size it found. If you switch to a local model in the middle of a long session, run `/compact` with the previous model first, or start a new session with `/new`.

### Local models with Ollama

To use models from an [Ollama](https://ollama.com) server on your network:

1. Set **Default Provider** to `ollama`.
2. Put the server address into **ollama_host**. Any of these work:
   - `192.168.68.50` (port `11434` is added automatically)
   - `192.168.68.50:11434`
   - `http://192.168.68.50:11434`
3. Optionally set **Default Model** to a model you have pulled (for example `qwen3:8b`). If it is empty or not on the server, the add-on uses the first model Ollama reports. The add-on log lists the models it found.

The Ollama server must accept connections from the network. Start it with `OLLAMA_HOST=0.0.0.0`. The agent sends a long system prompt with many tools, so raise Ollama's context size (for example `OLLAMA_CONTEXT_LENGTH=32768`) and use a model that supports tool calling.

### Safety: write-guard and backups

**Write-guard** (`write_guard`, default `strict`) stops the agent's built-in file tools (`write`, `edit` and obvious `bash` writes such as `>`, `rm`, `sed -i`, `cp`, `mv`) from changing files under `/homeassistant` other than `configuration.yaml` and the files it `!include`s. Scripts are checked too: Python or Node code run through `bash` (`python3 << EOF`) or through code-running tools such as `ctx_execute` is blocked when it writes files and names a protected path. This protects `.storage`, `secrets.yaml` and similar files from accidental edits. Changes made through the Home Assistant tools (`ha_*`) are not affected.

- `strict`: blocks the write and tells the agent why
- `warn`: only logs what would have been blocked
- `off`: disables the guard

When a write is blocked, the agent tells you which command unblocks it. To allow a path:

- type `/write-allow <glob>` in the terminal, for example `/write-allow www/**`. This takes effect immediately. `/write-allow` alone lists what is allowed, and `/write-allow remove <glob>` takes it back. Only you can run this; the agent can't run slash commands.
- or add the glob to **write_guard_allow** in the configuration and restart the add-on.

Globs are relative to `/homeassistant`, for example `custom_components/**`, `www/**` or `packages/*.yaml`.

**Automatic backups:** before the Home Assistant tools update or delete something, they save a snapshot to `/homeassistant/.pi-backups/mutations` and log the change. Ask the agent for the mutation log (`ha_mutations`), or use the `/ha-log` and `/ha-backups` commands in the terminal.

**Bash timeout:** agent shell commands time out after 60 seconds by default (maximum 600) so a hanging command can't block the agent.

### Environment

Set environment variables as `KEY=VALUE` pairs — one per entry. Use this for **API keys** and any other configuration.

#### API Keys

Add your provider's API key as an environment variable:

| Provider | Environment entry |
|----------|-------------------|
| Anthropic (Claude) | `ANTHROPIC_API_KEY=sk-ant-...` |
| OpenAI | `OPENAI_API_KEY=sk-...` |
| Google (Gemini) | `GEMINI_API_KEY=AI...` |
| OpenRouter | `OPENROUTER_API_KEY=sk-or-...` |
| Groq | `GROQ_API_KEY=gsk_...` |
| xAI (Grok) | `XAI_API_KEY=xai-...` |
| Mistral | `MISTRAL_API_KEY=...` |
| Cerebras | `CEREBRAS_API_KEY=...` |
| Hugging Face | `HF_TOKEN=hf_...` |
| Azure OpenAI | `AZURE_OPENAI_API_KEY=...` |
| GitHub Copilot | `GITHUB_TOKEN=gho_...` |
| OpenCode-Zen | `OPENCODE_ZEN_API_KEY=...` |
| OpenCode-Go | `OPENCODE_GO_API_KEY=...` |
| MiniMax | `MINIMAX_API_KEY=...` |
| Omniroute | `OMNIROUTE_API_KEY=...` |
| Amazon Bedrock | `AWS_ACCESS_KEY_ID=...` |
| | `AWS_SECRET_ACCESS_KEY=...` |
| | `AWS_REGION=us-east-1` |

You can add multiple entries to configure multiple providers or additional settings.

### Additional Packages

Alpine Linux packages to install at startup. Useful for tools your workflows need (e.g., `jq`, `yq`, `imagemagick`).
