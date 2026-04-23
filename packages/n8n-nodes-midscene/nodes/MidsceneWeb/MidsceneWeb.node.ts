/**
 * MidsceneWeb - Remote Chrome automation via Bridge Relay (WebSocket).
 * Corresponds to demo/demo-web.ts + demo/web-client.ts
 */
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { createRemoteAgent, type RemoteAgent } from './remote-page';
import * as yaml from 'js-yaml';
import * as vm from 'vm';
import * as dotenv from 'dotenv';
import { DEFAULT_ENV_TEXT, ENV_TEXT_DESCRIPTION } from '../shared';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class MidsceneWeb implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Midscene Web',
		name: 'midsceneWeb',
		icon: 'file:MidsceneWeb.svg',
		group: ['transform'],
		version: 1,
		description: 'Remote Chrome automation via Midscene Bridge Relay (WebSocket)',
		defaults: { name: 'Midscene Web' },
		inputs: ['main'] as any,
		outputs: ['main'] as any,
		credentials: [{ name: 'httpHeaderAuth', required: false }],
		properties: [
			{
				displayName: 'Relay URL',
				name: 'relayUrl',
				type: 'string',
				default: 'ws://localhost:3768',
				placeholder: 'ws://192.168.1.10:3768',
				description: 'WebSocket URL of the Bridge Relay server',
			},
			{
				displayName: 'Connection Mode',
				name: 'connectionMode',
				type: 'options',
				options: [
					{ name: 'New Tab', value: 'newTab' },
					{ name: 'Current Tab', value: 'currentTab' },
				],
				default: 'newTab',
				description: 'Open a new tab or use the current active tab',
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				displayOptions: { show: { connectionMode: ['newTab'] } },
				default: 'https://www.saucedemo.com/',
				description: 'URL to navigate to in new tab',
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
				default: `// agent: RemoteAgent (aiAct, aiAssert, aiQuery, aiTap...)
// sleep(ms), items, console
await agent.aiAct('type "standard_user" in user name input');
await agent.aiAct('type "secret_sauce" in password input');
await agent.aiAct('click Login Button');
await sleep(2000);
await agent.aiAssert('the page title is "Swag Labs"');
return { status: 'login success' };`,
				description: 'JavaScript code. Variables: agent, sleep, items, console',
				typeOptions: { editor: 'jsEditor' },
			},
			{
				displayName: 'YAML Script',
				name: 'yamlScript',
				type: 'string',
				displayOptions: { show: { scriptType: ['yaml'] } },
				default: `tasks:
  - name: login
    flow:
      - aiAct: type 'standard_user' in user name input
      - aiAct: type 'secret_sauce' in password input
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

		const relayUrl = this.getNodeParameter('relayUrl', 0) as string;
		const connectionMode = this.getNodeParameter('connectionMode', 0) as string;
		const aiContext = this.getNodeParameter('aiContext', 0) as string;
		const scriptType = this.getNodeParameter('scriptType', 0) as string;

		const agent = await createRemoteAgent({
			relayUrl,
			generateReport: false,
			aiActionContext: aiContext || undefined,
		});

		try {
			if (connectionMode === 'newTab') {
				const url = this.getNodeParameter('url', 0) as string;
				await agent.connectNewTabWithUrl(url);
			} else {
				await agent.connectCurrentTab();
			}
			await sleep(1000);

			if (scriptType === 'js') {
				const script = this.getNodeParameter('script', 0) as string;
				const sandbox = { agent, sleep, items, console, require };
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
		}

		if (returnData.length === 0) returnData.push({ json: { status: 'executed' } });
		return [returnData];
	}
}
