/* Declaration for the native-style armour drawer. */
export interface NativeWardrobeApi {
  readonly root: HTMLElement;
  readonly layer: HTMLElement;
  readonly version: string;
  open(patch?: Record<string, unknown>): NativeWardrobeApi;
  close(reason?: string, opts?: Record<string, unknown>): NativeWardrobeApi;
  update(patch?: Record<string, unknown>): NativeWardrobeApi;
  refresh(): NativeWardrobeApi;
  destroy(): void;
  getState(): Record<string, unknown>;
  getStateSnapshot(): Record<string, unknown>;
}
export declare function mountNativeWardrobe(root: Element, config?: Record<string, unknown>): NativeWardrobeApi;
export default mountNativeWardrobe;
