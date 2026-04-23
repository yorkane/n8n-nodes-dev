/**
 * Demo: Remote Android Control via Android Relay.
 *
 * This script runs on machine B and controls machine A's Android device.
 *
 * Prerequisites:
 * 1. Machine A: Relay server running with ENABLE_ANDROID_RELAY=true
 * 2. Set environment variables for AI model
 *
 * Usage:
 *   DEMO_ANDROID_RELAY_URL=ws://A_IP:3769 npm run demo:android
 */
import 'dotenv/config';
import { createRemoteAndroidAgent } from './android-client';

const ANDROID_RELAY_URL = process.env.DEMO_ANDROID_RELAY_URL || 'ws://localhost:3769';
const generateReport = process.env.GENERATE_REPORT !== 'false';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log(`Connecting to Android Relay at ${ANDROID_RELAY_URL}...`);

  const agent = await createRemoteAndroidAgent({
    relayUrl: ANDROID_RELAY_URL,
    generateReport,
    aiActionContext:
      'If any location, permission, user agreement, etc. popup, click agree. If login page pops up, close it.',
  });

  // Get device from agent for direct device operations
  const device = (agent as any).page as import('./android-client').RemoteAndroidDevice;

  console.log('Connection established!');

  // Launch a website in the browser
  console.log('Launching browser with ebay.com...');
  await device.launch('https://www.ebay.com');
  await sleep(5000);

  // Search for headphones
  console.log('Searching for headphones...');
  await agent.aiAct('type "Headphones" in search box, click search button');

  // Wait for results
  await agent.aiWaitFor('there is at least one headphone item on page');

  // Query items
  const items = await agent.aiQuery(
    '{itemTitle: string, price: Number}[], find item in list and corresponding price',
  );
  console.log('Headphones in stock:', items);

  // Check price
  const isMoreThan1000 = await agent.aiBoolean(
    'Is the price of the headphones more than 1000?',
  );
  console.log('isMoreThan1000:', isMoreThan1000);

  console.log('Android automation demo completed successfully!');
})();
