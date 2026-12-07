"use client";

import { useEffect, useState } from "react";

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const data: unknown = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : null;

  if (!response.ok) {
    const error = data && typeof data === "object" && "error" in data && typeof data.error === "string"
      ? data.error
      : response.status === 401
        ? "로그인이 만료되었습니다. 다시 로그인해 주세요."
        : "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    throw new ApiError(error, response.status);
  }

  return data as T;
}

export function send<T>(url: string, method: "POST" | "PATCH" | "DELETE", data?: object): Promise<T> {
  return request<T>(url, {
    method,
    ...(data === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  });
}

export function describeError(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "연결이 끊겼습니다. 잠시 후 다시 시도해 주세요.";
}

type Resource<T> = { url: string; data?: T; error?: string };

export function useResource<T>(url: string) {
  const [result, setResult] = useState<Resource<T>>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void request<T>(url, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ url, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ url, error: describeError(error) });
      });
    return () => controller.abort();
  }, [revision, url]);

  const current = result?.url === url ? result : undefined;

  return {
    data: current?.data,
    error: current?.error,
    loading: current === undefined,
    reload() {
      setRevision((previous) => previous + 1);
    },
  };
}
