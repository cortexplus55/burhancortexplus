"use client";

import { useEffect, useRef, useState } from "react";
import { takeExample, type ExampleLink } from "@/lib/platform/sample-continuity";

export function SampleExample({owner, topic, subject}: {owner: string; topic?: string | null; subject?: string | null}) {
  const [example, setExample] = useState<ExampleLink | null>(null);
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    setExample(takeExample(owner, topic, subject));
  }, [owner,topic,subject]);
  return example ? <aside className="als-example" aria-label="Örnek dersten devam">
    <p>{example.connection}</p>
    <p className="mt-2 font-medium">{example.example}</p>
  </aside> : null;
}
