/**
 * Remote Android Device Client - used on machine B to control machine A's Android device.
 *
 * Usage:
 *   import { createRemoteAndroidAgent } from './android-client';
 *   const agent = await createRemoteAndroidAgent({
 *     relayUrl: 'ws://A_IP:3769',
 *   });
 *   await agent.aiAct('tap on search box and type "hello"');
 */
import { Agent, type AgentOpt } from '@midscene/core/agent';
import {
  type AbstractInterface,
  type DeviceAction,
  defineActionTap,
  defineActionDoubleClick,
  defineActionKeyboardPress,
  defineActionScroll,
  defineActionDragAndDrop,
  defineActionClearInput,
  defineAction,
  defineActionSwipe,
  defineActionCursorMove,
  defineActionPinch,
} from '@midscene/core/device';
import type {
  ElementCacheFeature,
  ElementTreeNode,
  InterfaceType,
  LocateResultElement,
  Point,
  Rect,
  Size,
} from '@midscene/core';
import { getMidsceneLocationSchema, z } from '@midscene/core';
import { io as ClientIO, type Socket } from 'socket.io-client';

// Inline type for locate results
interface LocateElement {
  center: [number, number];
  [key: string]: any;
}

// Bridge protocol events
const BridgeEvent = {
  Call: 'bridge-call',
  CallResponse: 'bridge-call-response',
  Connected: 'bridge-connected',
  Refused: 'bridge-refused',
} as const;

interface BridgeCallRequest {
  id: string;
  method: string;
  args: any[];
}

interface BridgeCallResponse {
  id: string;
  response: any;
  error?: any;
}

/**
 * Remote Android Device - proxies all calls to the Android Relay Server on Machine A.
 * Implements AbstractInterface with interfaceType='android' so Midscene Agent uses
 * Android-specific action space (Swipe, LongPress, PullGesture, etc.)
 */
export class RemoteAndroidDevice implements AbstractInterface {
  interfaceType: InterfaceType = 'android';
  private socket: Socket | null = null;
  private callId = 0;
  private pendingCalls = new Map<
    string,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timeout: NodeJS.Timeout;
    }
  >();

  constructor(private relayUrl: string) {}

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = ClientIO(this.relayUrl, {
        reconnection: false,
        transports: ['websocket'],
      });

      const timeout = setTimeout(() => {
        this.socket?.close();
        reject(new Error(`Failed to connect to Android Relay at ${this.relayUrl}`));
      }, 15000);

      this.socket.on(BridgeEvent.Connected, () => {
        clearTimeout(timeout);
        console.log(`[RemoteAndroid] Connected to relay at ${this.relayUrl}`);
        resolve();
      });

      this.socket.on(BridgeEvent.Refused, (reason: string) => {
        clearTimeout(timeout);
        reject(new Error(`Connection refused: ${reason}`));
      });

      this.socket.on('connect_error', (err: any) => {
        clearTimeout(timeout);
        reject(new Error(`Connect error: ${err?.message || err}`));
      });

      this.socket.on(BridgeEvent.CallResponse, (resp: BridgeCallResponse) => {
        const pending = this.pendingCalls.get(resp.id);
        if (pending) {
          this.pendingCalls.delete(resp.id);
          clearTimeout(pending.timeout);
          if (resp.error) {
            pending.reject(new Error(typeof resp.error === 'string' ? resp.error : String(resp.error)));
          } else {
            pending.resolve(resp.response);
          }
        }
      });

      this.socket.on('disconnect', () => {
        for (const [, pending] of this.pendingCalls) {
          clearTimeout(pending.timeout);
          pending.reject(new Error('Disconnected from Android Relay'));
        }
        this.pendingCalls.clear();
      });
    });
  }

  private async call(method: string, ...args: any[]): Promise<any> {
    if (!this.socket?.connected) {
      throw new Error('Not connected to Android Relay');
    }
    const id = String(this.callId++);

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingCalls.delete(id);
        reject(new Error(`Call timeout: ${method}`));
      }, 120000); // 2 min timeout for Android (ADB operations can be slow)

      this.pendingCalls.set(id, { resolve, reject, timeout });
      this.socket!.emit(BridgeEvent.Call, { id, method, args } as BridgeCallRequest);
    });
  }

  // ===== AbstractInterface implementation =====

  actionSpace(): DeviceAction[] {
    const device = this;
    return [
      // Tap
      defineActionTap(async (param) => {
        const el = param.locate as LocateElement;
        if (!el) throw new Error('Element not found, cannot tap');
        await device.call('mouse.click', el.center[0], el.center[1]);
      }),
      // Double Click
      defineActionDoubleClick(async (param) => {
        const el = param.locate as LocateElement;
        if (!el) throw new Error('Element not found, cannot double click');
        await device.call('mouse.doubleClick', el.center[0], el.center[1]);
      }),
      // Input (Android-specific with clear/replace/typeOnly modes)
      defineAction({
        name: 'Input',
        description: 'Input text into the input field',
        interfaceAlias: 'aiInput',
        paramSchema: z.object({
          value: z
            .string()
            .describe(
              'The text to input. Provide the final content for replace/append modes, or an empty string when using clear mode to remove existing text.',
            ),
          autoDismissKeyboard: z
            .boolean()
            .optional()
            .describe(
              'If true, the keyboard will be dismissed after the input is completed. Do not set it unless the user asks you to do so.',
            ),
          mode: z.preprocess(
            (val) => (val === 'append' ? 'typeOnly' : val),
            z
              .enum(['replace', 'clear', 'typeOnly'])
              .default('replace')
              .optional()
              .describe(
                'Input mode: "replace" (default) - clear the field and input the value; "typeOnly" - type the value directly without clearing the field first; "clear" - clear the field without inputting new text.',
              ),
          ),
          locate: getMidsceneLocationSchema()
            .describe('The input field to be filled')
            .optional(),
        }),
        sample: {
          value: 'test@example.com',
          locate: { prompt: 'the email input field' },
        },
        call: async (param: {
          value: string;
          autoDismissKeyboard?: boolean;
          mode?: 'replace' | 'clear' | 'typeOnly';
          locate?: LocateResultElement;
        }) => {
          const element = param.locate as LocateElement | undefined;
          if (param.mode !== 'typeOnly' && element) {
            await device.call('clearInput', element);
          }
          if (param.mode === 'clear') return;
          if (!param || !param.value) return;
          await device.call('keyboard.type', param.value, {
            autoDismissKeyboard: param.autoDismissKeyboard,
          });
        },
      }),
      // Scroll
      defineActionScroll(async (param) => {
        const element = param.locate as LocateElement | undefined;
        const startingPoint = element
          ? { left: element.center[0], top: element.center[1] }
          : undefined;
        const scrollToEventName = param?.scrollType;
        if (scrollToEventName === 'scrollToTop') {
          await device.call('scrollUntilTop', startingPoint);
        } else if (scrollToEventName === 'scrollToBottom') {
          await device.call('scrollUntilBottom', startingPoint);
        } else if (scrollToEventName === 'scrollToRight') {
          await device.call('scrollUntilRight', startingPoint);
        } else if (scrollToEventName === 'scrollToLeft') {
          await device.call('scrollUntilLeft', startingPoint);
        } else {
          const dir = param?.direction || 'down';
          const dist = param?.distance ?? undefined;
          if (dir === 'down') await device.call('scrollDown', dist, startingPoint);
          else if (dir === 'up') await device.call('scrollUp', dist, startingPoint);
          else if (dir === 'left') await device.call('scrollLeft', dist, startingPoint);
          else if (dir === 'right') await device.call('scrollRight', dist, startingPoint);
        }
      }),
      // Drag and Drop
      defineActionDragAndDrop(async (param) => {
        const from = param.from as LocateElement;
        const to = param.to as LocateElement;
        if (!from || !to) throw new Error('Missing from/to for drag');
        await device.call('mouse.drag',
          { x: from.center[0], y: from.center[1] },
          { x: to.center[0], y: to.center[1] },
        );
      }),
      // Swipe (Android-specific)
      defineActionSwipe(async (param) => {
        // Normalize swipe params and delegate to server
        const screenSize = await device.size();
        const { normalizeMobileSwipeParam } = await import('@midscene/core/device');
        const { startPoint, endPoint, duration, repeatCount } =
          normalizeMobileSwipeParam(param, screenSize);
        for (let i = 0; i < repeatCount; i++) {
          await device.call('mouse.drag', startPoint, endPoint, duration);
        }
      }),
      // Keyboard Press
      defineActionKeyboardPress(async (param) => {
        await device.call('keyboard.press', param.keyName);
      }),
      // Cursor Move (Android uses arrow keys)
      defineActionCursorMove(async (param) => {
        const arrowKey = param.direction === 'left' ? 'ArrowLeft' : 'ArrowRight';
        const times = param.times ?? 1;
        for (let i = 0; i < times; i++) {
          await device.call('keyboard.press', arrowKey);
        }
      }),
      // Long Press (Android-specific)
      defineAction<
        z.ZodObject<{
          duration: z.ZodOptional<z.ZodNumber>;
          locate: ReturnType<typeof getMidsceneLocationSchema>;
        }>,
        {
          duration?: number;
          locate: LocateResultElement;
        }
      >({
        name: 'LongPress',
        description: 'Trigger a long press on the screen at specified element',
        paramSchema: z.object({
          duration: z
            .number()
            .optional()
            .describe('The duration of the long press in milliseconds'),
          locate: getMidsceneLocationSchema().describe(
            'The element to be long pressed',
          ),
        }),
        sample: {
          locate: { prompt: 'the message bubble' },
        },
        call: async (param) => {
          const element = param.locate as LocateElement | undefined;
          if (!element) {
            throw new Error('LongPress requires an element to be located');
          }
          const [x, y] = element.center;
          await device.call('longPress', x, y, param?.duration);
        },
      }),
      // Pull Gesture (Android-specific: pull-to-refresh)
      defineAction<
        z.ZodObject<{
          direction: z.ZodEnum<['up', 'down']>;
          distance: z.ZodOptional<z.ZodNumber>;
          duration: z.ZodOptional<z.ZodNumber>;
          locate: z.ZodOptional<ReturnType<typeof getMidsceneLocationSchema>>;
        }>,
        {
          direction: 'up' | 'down';
          distance?: number;
          duration?: number;
          locate?: LocateResultElement;
        }
      >({
        name: 'PullGesture',
        description: 'Trigger pull down to refresh or pull up actions',
        paramSchema: z.object({
          direction: z.enum(['up', 'down']).describe('The direction to pull'),
          distance: z
            .number()
            .optional()
            .describe('The distance to pull (in pixels)'),
          duration: z
            .number()
            .optional()
            .describe('The duration of the pull (in milliseconds)'),
          locate: getMidsceneLocationSchema()
            .optional()
            .describe('The element to start the pull from (optional)'),
        }),
        sample: {
          direction: 'down',
          locate: { prompt: 'the center of the content list area' },
        },
        call: async (param) => {
          const element = param.locate as LocateElement | undefined;
          const startPoint = element
            ? { left: element.center[0], top: element.center[1] }
            : undefined;
          if (param.direction === 'down') {
            await device.call('pullDown', startPoint, param.distance, param.duration);
          } else if (param.direction === 'up') {
            await device.call('pullUp', startPoint, param.distance, param.duration);
          }
        },
      }),
      // Clear Input
      defineActionClearInput(async (param) => {
        const el = param.locate as LocateElement | undefined;
        await device.call('clearInput', el);
      }),
    ];
  }

  async screenshotBase64(): Promise<string> {
    return await this.call('screenshotBase64');
  }

  async size(): Promise<Size> {
    return await this.call('size');
  }

  async url(): Promise<string> {
    return '';
  }

  // Android mode doesn't have element trees — AI operates on screenshots only
  async getElementsNodeTree(): Promise<ElementTreeNode<any>> {
    return { node: null, children: [] } as any;
  }

  async cacheFeatureForPoint(
    _center: [number, number],
    _options?: any,
  ): Promise<ElementCacheFeature> {
    return { xpaths: [] };
  }

  async rectMatchesCacheFeature(_feature: ElementCacheFeature): Promise<Rect> {
    throw new Error('Cache feature not supported in android mode');
  }

  // ===== Android-specific methods =====

  /** Launch an app or URL on the device */
  async launch(uri: string): Promise<void> {
    await this.call('launch', uri);
  }

  /** Terminate (force-stop) an app */
  async terminate(uri: string): Promise<void> {
    await this.call('terminate', uri);
  }

  /** Press the Back button */
  async back(): Promise<void> {
    await this.call('back');
  }

  /** Press the Home button */
  async home(): Promise<void> {
    await this.call('home');
  }

  /** Open Recent Apps */
  async recentApps(): Promise<void> {
    await this.call('recentApps');
  }

  async destroy(): Promise<void> {
    await this.call('destroy').catch(() => {});
    this.socket?.disconnect();
    this.socket = null;
  }
}

/**
 * Agent for remote Android device control.
 */
export class RemoteAndroidAgent extends Agent<RemoteAndroidDevice> {
  constructor(device: RemoteAndroidDevice, opts?: AgentOpt) {
    super(device, opts);
  }
}

/**
 * Create a remote Android agent connected to an Android Relay.
 *
 * @example
 * ```typescript
 * const agent = await createRemoteAndroidAgent({
 *   relayUrl: 'ws://192.168.1.13:3769',
 * });
 * await agent.aiAct('tap on the search box');
 * await agent.aiAct('type "headphones" in search box');
 * ```
 */
export async function createRemoteAndroidAgent(
  options: {
    relayUrl: string;
  } & AgentOpt,
): Promise<RemoteAndroidAgent> {
  const { relayUrl, ...agentOpts } = options;
  const device = new RemoteAndroidDevice(relayUrl);
  await device.connect();
  return new RemoteAndroidAgent(device, agentOpts);
}
