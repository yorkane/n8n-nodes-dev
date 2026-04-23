/**
 * MidsceneAndroid - Remote Android device automation via Android Relay (WebSocket).
 */
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { createRemoteAndroidAgent } from './android-client';
import * as yaml from 'js-yaml';
import * as vm from 'vm';
import * as dotenv from 'dotenv';
import { DEFAULT_ENV_TEXT, ENV_TEXT_DESCRIPTION } from '../shared';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class MidsceneAndroid implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Midscene Android',
		name: 'midsceneAndroid',
		icon: 'file:MidsceneAndroid.svg',
		group: ['transform'],
		version: 1,
		description: 'Remote Android device automation via Midscene Android Relay (WebSocket)',
		defaults: { name: 'Midscene Android' },
		inputs: ['main'] as any,
		outputs: ['main'] as any,
		credentials: [{ name: 'httpHeaderAuth', required: false }],
		properties: [
			{
				displayName: 'Relay URL',
				name: 'relayUrl',
				type: 'string',
				default: 'ws://localhost:3769',
				placeholder: 'ws://192.168.1.10:3769',
				description: 'WebSocket URL of the Android Relay server',
			},
			{
				displayName: 'AI Context',
				name: 'aiContext',
				type: 'string',
				default: 'If any location, permission, user agreement, etc. popup, click agree. If login page pops up, close it.',
				description: 'Context hint for AI actions (e.g. OS type, app state, popup handling)',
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
				default: `// agent: RemoteAndroidAgent (aiAct, aiAssert, aiQuery, aiTap...)
// device: RemoteAndroidDevice (launch, home, back, recentApps)
// sleep(ms), items, console

// Example:
// await device.launch('https://www.ebay.com');
// await sleep(5000);
// await agent.aiAct('type "Headphones" in search box, click search button');

return { status: 'done' };`,
				description: 'JavaScript code. Variables: agent, device, sleep, items, console',
				typeOptions: { editor: 'jsEditor' },
			},
			{
				displayName: 'YAML Script',
				name: 'yamlScript',
				type: 'string',
				displayOptions: { show: { scriptType: ['yaml'] } },
				default: `tasks:
  - name: demo android automation
    flow:
      - aiAct: tap on search box and type "hello"
      - aiAssert: search results are displayed`,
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
		const aiContext = this.getNodeParameter('aiContext', 0) as string;
		const scriptType = this.getNodeParameter('scriptType', 0) as string;

		const agent = await createRemoteAndroidAgent({
			relayUrl,
			generateReport: false,
			aiActionContext: aiContext || undefined,
		});

		// Get the device object from the agent for direct device operations
		const device = (agent as any).page;

		try {
			if (scriptType === 'js') {
				const script = this.getNodeParameter('script', 0) as string;
				const sandbox = { agent, device, sleep, items, console, require };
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
