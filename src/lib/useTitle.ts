"use client";
import { useEffect } from "react";
export function useTitle(t: string) { useEffect(() => { document.title = `Anchorline Capital · ${t}`; }, [t]); }
