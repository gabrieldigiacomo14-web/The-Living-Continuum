// Globals provided by the Yumina sandbox (React and the SDK hook are passed
// into the card's module scope) and by the local harness page.
import type * as ReactNS from "react";
import type { YuminaApi } from "../platform/host";

declare global {
  const React: typeof ReactNS;
  namespace React {
    type ReactNode = ReactNS.ReactNode;
    type CSSProperties = ReactNS.CSSProperties;
  }
  // eslint-disable-next-line no-var
  var useYumina: (() => YuminaApi) | undefined;
}
export {};
