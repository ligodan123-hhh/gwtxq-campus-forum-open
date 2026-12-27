"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  detectPwaInstallEnvironment,
  type PwaInstallEnvironment,
  type PwaInstallState,
} from "@/lib/pwa-install";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
};

type PwaInstallContextValue = {
  state: PwaInstallState;
  requestInstall: () => Promise<void>;
};

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const promptRef = useRef<InstallPromptEvent | null>(null);
  const environmentRef = useRef<PwaInstallEnvironment>("desktop");
  const [state, setState] = useState<PwaInstallState>({
    status: "checking",
    canPrompt: false,
  });

  useEffect(() => {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    environmentRef.current = detectPwaInstallEnvironment({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
    });
    const updateEnvironment = () => {
      if (isStandalone()) {
        promptRef.current = null;
        setState({
          status: "installed",
          canPrompt: false,
          environment: environmentRef.current,
        });
        return;
      }
      if (promptRef.current) {
        setState({
          status: "available",
          canPrompt: true,
          environment: environmentRef.current,
        });
        return;
      }
      setState({
        status: "manual",
        canPrompt: false,
        environment: environmentRef.current,
      });
    };
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (isStandalone()) return;
      promptRef.current = event as InstallPromptEvent;
      setState({
        status: "available",
        canPrompt: true,
        environment: environmentRef.current,
      });
    };
    const onInstalled = () => {
      promptRef.current = null;
      setState({
        status: "installed",
        canPrompt: false,
        environment: environmentRef.current,
        message: "校园同学圈已安装，可以从桌面或主屏幕打开。",
      });
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("pageshow", updateEnvironment);
    if (typeof displayMode.addEventListener === "function") {
      displayMode.addEventListener("change", updateEnvironment);
    } else {
      displayMode.addListener(updateEnvironment);
    }
    updateEnvironment();
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("pageshow", updateEnvironment);
      if (typeof displayMode.removeEventListener === "function") {
        displayMode.removeEventListener("change", updateEnvironment);
      } else {
        displayMode.removeListener(updateEnvironment);
      }
    };
  }, []);

  const requestInstall = useCallback(async () => {
    const prompt = promptRef.current;
    if (!prompt) {
      setState({
        status: "manual",
        canPrompt: false,
        environment: environmentRef.current,
        message: "当前浏览器没有提供可调用的安装窗口，请按下方方法安装。",
      });
      return;
    }
    setState({
      status: "prompting",
      canPrompt: false,
      environment: environmentRef.current,
    });
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      promptRef.current = null;
      if (choice.outcome === "accepted") {
        setState({
          status: "accepted",
          canPrompt: false,
          environment: environmentRef.current,
          message: "已确认安装请求，请等待浏览器完成安装。",
        });
      } else {
        setState({
          status: "cancelled",
          canPrompt: false,
          environment: environmentRef.current,
          message: "已取消安装。需要时可刷新页面，或从浏览器菜单重新安装。",
        });
      }
    } catch {
      promptRef.current = null;
      setState({
        status: "error",
        canPrompt: false,
        environment: environmentRef.current,
        message: "浏览器没有打开安装窗口，请按下方方法安装。",
      });
    }
  }, []);

  const value = useMemo(
    () => ({ state, requestInstall }),
    [requestInstall, state],
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall() {
  const context = useContext(PwaInstallContext);
  if (!context) {
    throw new Error("usePwaInstall must be used inside PwaInstallProvider");
  }
  return context;
}
