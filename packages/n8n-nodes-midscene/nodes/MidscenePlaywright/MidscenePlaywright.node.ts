/**
 * MidscenePlaywright - Remote Chrome automation via Playwright CDP connection.
 * Connects to a remote browser using Chrome DevTools Protocol (CDP) WebSocket URL,
 * then uses Midscene PlaywrightAgent for AI-driven automation.
 *
 * Based on: demo/remote-playwright-demo.ts
 */
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import * as yaml from 'js-yaml';
import * as vm from 'vm';
import * as dotenv from 'dotenv';
import { DEFAULT_ENV_TEXT, ENV_TEXT_DESCRIPTION } from '../shared';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class MidscenePlaywright implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Midscene Playwright',
		name: 'midscenePlaywright',
		icon: 'file:MidscenePlaywright.svg',
		group: ['transform'],
		version: 1,
		description: 'Remote Chrome automation via Playwright CDP connection + Midscene AI',
		defaults: { name: 'Midscene Playwright' },
		inputs: ['main'] as any,
		outputs: ['main'] as any,
		credentials: [{ name: 'httpHeaderAuth', required: false }],
		properties: [
			{
				displayName: 'CDP WebSocket URL',
				name: 'cdpWsUrl',
				type: 'string',
				default: 'ws://192.168.1.11:9223',
				placeholder: 'ws://host:port',
				description: 'Chrome DevTools Protocol WebSocket URL for remote browser connection',
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				default: 'https://www.saucedemo.com/',
				description: 'URL to navigate to',
			},
			{
				displayName: 'Viewport',
				name: 'viewport',
				type: 'options',
				options: [
					{ name: '1920 × 1080 (Full HD)', value: '1920x1080' },
					{ name: '1280 × 720 (HD)', value: '1280x720' },
					{ name: '1080 × 1920 (Mobile Portrait)', value: '1080x1920' },
					{ name: '720 × 1280 (Mobile Portrait HD)', value: '720x1280' },
				],
				default: '1280x720',
				description: 'Browser viewport resolution',
			},
			{
				displayName: 'AI Context',
				name: 'aiContext',
				type: 'string',
				default: 'If asked whether to save the password, click "Do Not Save" uniformly',
				description: 'Context hint for AI actions',
				typeOptions: { rows: 2 },
			},
			{
				displayName: 'Script Type',
				name: 'scriptType',
				type: 'options',
				options: [
					{ name: 'JavaScript', value: 'js' },
					{ name: 'YAML', value: 'yaml' },
				],
				default: 'js',
			},
			{
				displayName: 'Script',
				name: 'script',
				type: 'string',
				displayOptions: { show: { scriptType: ['js'] } },
				default: `// agent: PlaywrightAgent (aiAct, aiAssert, aiQuery, aiTap, aiWaitFor...)
// page: Playwright Page object (goto, click, fill, evaluate...)
// sleep(ms), items, console

await agent.aiAct('type "standard_user" in user name input');
await agent.aiAct('type "secret_sauce" in password input');
await agent.aiAct('click Login Button');
await sleep(2000);
await agent.aiAssert('the page title is "Swag Labs"');
return { status: 'login success' };`,
				description: 'JavaScript code. Variables: agent, page, sleep, items, console',
				typeOptions: { editor: 'jsEditor' },
			},
			{
				displayName: 'YAML Script',
				name: 'yamlScript',
				type: 'string',
				displayOptions: { show: { scriptType: ['yaml'] } },
				default: `tasks:
  - name: login to saucedemo
    flow:
      - aiAct: type "standard_user" in user name input
      - aiAct: type "secret_sauce" in password input
      - aiAct: click Login Button
      - aiAssert: the page title is "Swag Labs"`,
				description: 'YAML automation script',
				typeOptions: { rows: 12 },
			},
			{
				displayName: 'Environment Variables',
				name: 'envText',
				type: 'string',
				default: DEFAULT_ENV_TEXT,
				description: ENV_TEXT_DESCRIPTION,
				typeOptions: { rows: 6 },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		// Apply credentials
		try {
			const cred = await this.getCredentials('httpHeaderAuth');
			if (cred) process.env.OPENAI_API_KEY = cred.value as string;
		} catch { /* optional */ }

		// Apply env vars
		const envText = this.getNodeParameter('envText', 0) as string;
		if (envText) {
			for (const [k, v] of Object.entries(dotenv.parse(envText))) process.env[k] = v;
		}

		let cdpWsUrl = this.getNodeParameter('cdpWsUrl', 0) as string;
		const url = this.getNodeParameter('url', 0) as string;
		const viewportStr = this.getNodeParameter('viewport', 0) as string;
		const [viewportWidth, viewportHeight] = viewportStr.split('x').map(Number);
		const aiContext = this.getNodeParameter('aiContext', 0) as string;
		const scriptType = this.getNodeParameter('scriptType', 0) as string;

		// playwright-core is external (not bundled), loaded at runtime
		const { chromium } = require('playwright-core');
		// @midscene/web is bundled by esbuild
		const { PlaywrightAgent } = require('@midscene/web/playwright');

		// Auto-resolve CDP endpoint URL
		// User can enter: 192.168.1.11:9223, http://host:port, ws://host:port
		// We resolve the proper /devtools/browser/UUID URL via /json/version
		if (!cdpWsUrl.includes('/devtools/')) {
			let httpUrl = cdpWsUrl
				.replace(/^ws:\/\//, 'http://')
				.replace(/^wss:\/\//, 'https://');
			if (!httpUrl.startsWith('http')) httpUrl = `http://${httpUrl}`;
			httpUrl = httpUrl.replace(/\/+$/, '');
			try {
				const resp = await fetch(`${httpUrl}/json/version`);
				const info = await resp.json() as any;
				if (info.webSocketDebuggerUrl) {
					cdpWsUrl = info.webSocketDebuggerUrl;
				}
			} catch (e) {
				if (!cdpWsUrl.startsWith('http') && !cdpWsUrl.startsWith('ws')) {
					cdpWsUrl = `http://${cdpWsUrl}`;
				}
			}
		}

		const browser = await chromium.connectOverCDP(cdpWsUrl);

		const context = browser.contexts()[0];
		const page = context.pages()[0] || await context.newPage();

		await page.setViewportSize({ width: viewportWidth, height: viewportHeight });
		await page.goto(url);
		await sleep(2000);

		const agent = new PlaywrightAgent(page, {
			aiActionContext: aiContext || undefined,
		});

		try {
			if (scriptType === 'js') {
				const script = this.getNodeParameter('script', 0) as string;
				const sandbox = { agent, page, sleep, items, console, require };
				vm.createContext(sandbox);
				const result = await vm.runInContext(`(async () => { ${script} })()`, sandbox);
				if (result) {
					Array.isArray(result) ? returnData.push(...result) : (typeof result === 'object' && returnData.push({ json: result }));
				}
			} else {
				const yamlContent = this.getNodeParameter('yamlScript', 0) as string;
				const parsed = yaml.load(yamlContent) as any;
				const tasks = Array.isArray(parsed) ? parsed : (parsed?.tasks || []);
				for (const task of tasks) {
					const flow = task.flow || [task];
					for (const step of flow) {
						if (step.aiAct || step.ai) await agent.aiAct(step.aiAct || step.ai);
						else if (step.aiAssert || step.assert) await agent.aiAssert(step.aiAssert || step.assert);
						else if (step.aiQuery || step.query) {
							const answer = await agent.aiQuery(step.aiQuery || step.query);
							returnData.push({ json: { query: step.aiQuery || step.query, answer, name: step.name } });
						}
					}
				}
			}
		} catch (error) {
			if (this.continueOnFail()) {
				returnData.push({ json: { error: (error as Error).message } });
			} else { throw error; }
		} finally {
			await agent.destroy();
			// Don't close the browser - we're connecting to a shared remote browser
		}

		if (returnData.length === 0) returnData.push({ json: { status: 'executed' } });
		return [returnData];
	}
}
