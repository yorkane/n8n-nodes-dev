/**
 * MidscenePC - Remote desktop automation via Computer Relay (WebSocket).
 * Corresponds to demo/demo-computer.ts + demo/computer-client.ts
 */
import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { createRemoteComputerAgent } from './remote-computer';
import * as yaml from 'js-yaml';
import * as vm from 'vm';
import * as dotenv from 'dotenv';
import { DEFAULT_ENV_TEXT, ENV_TEXT_DESCRIPTION } from '../shared';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class MidscenePC implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Midscene PC',
		name: 'midscenePc',
		icon: 'file:MidscenePC.svg',
		group: ['transform'],
		version: 1,
		description: 'Remote desktop automation via Midscene Computer Relay (WebSocket)',
		defaults: { name: 'Midscene PC' },
		inputs: ['main'] as any,
		outputs: ['main'] as any,
		credentials: [{ name: 'httpHeaderAuth', required: false }],
		properties: [
			{
				displayName: 'Relay URL',
				name: 'relayUrl',
				type: 'string',
				default: 'ws://localhost:3767',
				placeholder: 'ws://192.168.1.10:3767',
				description: 'WebSocket URL of the Computer Relay server',
			},
			{
				displayName: 'AI Context',
				name: 'aiContext',
				type: 'string',
				default: 'If asked whether to save the password, click "Do Not Save" uniformly. This is a remote desktop controlled via relay.',
				description: 'Context hint for AI actions (e.g. OS type, app state)',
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
				default: `// agent: RemoteComputerAgent (aiAct, aiAssert, aiQuery, aiTap...)
// sleep(ms), items, console
await agent.aiAct('press Super key to open start menu');
await sleep(500);
await agent.aiAct('type "Chrome" and press Enter');
await sleep(3000);
await agent.aiAssert('Chrome browser is open');
return { status: 'done' };`,
				description: 'JavaScript code. Variables: agent, sleep, items, console',
				typeOptions: { editor: 'jsEditor' },
			},
			{
				displayName: 'YAML Script',
				name: 'yamlScript',
				type: 'string',
				displayOptions: { show: { scriptType: ['yaml'] } },
				default: `tasks:
  - name: open browser
    flow:
      - aiAct: press Super key to open start menu
      - aiAct: type "Chrome" and press Enter
      - aiAssert: Chrome browser is open`,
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

		const agent = await createRemoteComputerAgent({
			relayUrl,
			generateReport: false,
			aiActionContext: aiContext || undefined,
		});

		try {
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
