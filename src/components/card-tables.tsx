"use client";

import { useEffect } from "react";

/**
 * Copies each column header into a data-label on the matching cells of every
 * `table.table-cards`, so the phone "card" layout (see globals.css) can show
 * the label above each value. Renders nothing.
 */
function labelTables() {
  document.querySelectorAll<HTMLTableElement>("table.table-cards").forEach((table) => {
    const labels = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
    table.querySelectorAll("tbody tr, tfoot tr").forEach((row) => {
      Array.from(row.children).forEach((cell, index) => {
        const label = labels[index] ?? "";
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
      });
    });
  });
}

export function CardTables() {
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(labelTables);
    };
    labelTables();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
