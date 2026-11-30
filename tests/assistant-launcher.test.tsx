// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";
import {
  AssistantLauncherProvider,
  useAssistantLauncher,
} from "@/components/assistant/AssistantLauncher";

// #1796: the provider lazy-loads HelpAssistant, and vitest transforms that module graph on its
// first import. On a Windows checkout that cold transform alone outran the 5 s budget below, so
// the test failed locally on every run while passing in CI. Warm it here, so the test times the
// open and close, not the transform.
beforeAll(async () => {
  await import("@/components/assistant/HelpAssistant");
}, 60_000);

afterEach(cleanup);

function HelpButton() {
  const assistant = useAssistantLauncher();
  return <button onClick={(event) => assistant?.open(event.currentTarget)}>Get help</button>;
}

it("loads the assistant on demand and restores focus to the opener", async () => {
  render(
    <AssistantLauncherProvider vendorName="Aheed">
      <HelpButton />
    </AssistantLauncherProvider>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  const opener = screen.getByRole("button", { name: "Get help" });
  opener.focus();
  fireEvent.click(opener);
  expect(await screen.findByRole("dialog", {}, { timeout: 5000 })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close help assistant" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(opener));
});
