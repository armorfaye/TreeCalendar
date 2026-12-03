import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { useEffect, useMemo, useRef } from "react";

import { GRAPH_CATEGORIES } from "@/lib/event-graph";
import { EDGES, NODES, categoryColor, type Edge, type Node } from "@/lib/stanford-index";

type SimNode = SimulationNodeDatum & { id: string; node: Node; r: number };
type SimLink = SimulationLinkDatum<SimNode> & { kind: string; w: number };

export type GraphProps = {
  selected: string | null;
  highlighted: Set<string>;
  hiddenCategories: Set<string>;
  onSelect: (id: string | null) => void;
  height: number;
  /** Defaults to the static index; Explore passes the index plus live events. */
  graphNodes?: Node[];
  graphEdges?: Edge[];
};

const radiusOf = (n: Node) =>
  n.kind === "event" ? 1.8 : n.kind === "resource" ? 3.2 : n.kind === "organizer" ? 3 + Math.min(12, Math.sqrt(n.inbound * 1.5)) : 4 + Math.min(14, Math.sqrt(n.inbound * 2 + n.pages));
/** Events have no sector of their own: they sit next to the site or organizer that runs them. */
const anchored = (n: SimNode) => n.node.kind !== "event";

export function KnowledgeGraph({ selected, highlighted, hiddenCategories, onSelect, height, graphNodes = NODES, graphEdges = EDGES }: GraphProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ selected, highlighted, hiddenCategories, view: { x: 0, y: 0, k: 0.75 }, hover: null as SimNode | null });
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const { nodes, links, adj } = useMemo(() => {
    const cats = GRAPH_CATEGORIES.map((c) => c.id);
    const seed = new Map<string, { x: number; y: number }>();
    const nodes: SimNode[] = graphNodes.map((n, i) => {
      // Start each event beside its parent so the layout settles quickly.
      const parent = n.parent ? seed.get(n.parent) : undefined;
      const a = (cats.indexOf(n.category) / cats.length) * Math.PI * 2;
      const p = parent ? { x: parent.x + ((i % 11) - 5) * 2, y: parent.y + ((i % 13) - 6) * 2 } : { x: Math.cos(a) * 200 + (i % 7) * 3, y: Math.sin(a) * 200 + (i % 5) * 3 };
      seed.set(n.id, p);
      return { id: n.id, node: n, r: radiusOf(n), ...p };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links: SimLink[] = graphEdges.filter((e) => byId.has(e.s) && byId.has(e.t)).map((e) => ({ source: byId.get(e.s)!, target: byId.get(e.t)!, kind: e.kind, w: e.w }));
    const adj = new Map<string, Set<string>>();
    for (const e of graphEdges) {
      if (!adj.has(e.s)) adj.set(e.s, new Set());
      if (!adj.has(e.t)) adj.set(e.t, new Set());
      adj.get(e.s)!.add(e.t);
      adj.get(e.t)!.add(e.s);
    }
    return { nodes, links, adj };
  }, [graphNodes, graphEdges]);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    const cats = GRAPH_CATEGORIES.map((x) => x.id);
    const anchor = (n: SimNode) => {
      const a = (cats.indexOf(n.node.category) / cats.length) * Math.PI * 2;
      return { x: Math.cos(a) * 340, y: Math.sin(a) * 250 };
    };
    const sim: Simulation<SimNode, SimLink> = forceSimulation(nodes)
      .force(
        "link",
        forceLink<SimNode, SimLink>(links)
          .id((d) => d.id)
          .distance((l) => (l.kind === "event" ? 10 : l.kind === "part" ? 18 : l.kind === "topic" ? 60 : 80))
          .strength((l) => (l.kind === "event" ? 0.7 : l.kind === "part" ? 0.8 : l.kind === "topic" ? 0.25 : Math.min(0.12, 0.02 * l.w))),
      )
      .force("charge", forceManyBody<SimNode>().strength((d) => (d.node.kind === "event" ? -3 : -18 - d.r * 4)).distanceMax(400))
      .force("collide", forceCollide<SimNode>((d) => d.r + 1.5))
      .force("x", forceX<SimNode>((d) => anchor(d).x).strength((d) => (anchored(d) ? 0.11 : 0)))
      .force("y", forceY<SimNode>((d) => anchor(d).y).strength((d) => (anchored(d) ? 0.11 : 0)))
      .alphaDecay(0.025);

    let raf = 0;
    const draw = () => {
      raf = 0;
      const dpr = window.devicePixelRatio || 1;
      const W = c.clientWidth;
      const H = c.clientHeight;
      if (c.width !== W * dpr || c.height !== H * dpr) {
        c.width = W * dpr;
        c.height = H * dpr;
      }
      const { view, selected, highlighted, hiddenCategories, hover } = state.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(W / 2 + view.x, H / 2 + view.y);
      ctx.scale(view.k, view.k);
      const focus = selected ? adj.get(selected) ?? new Set<string>() : null;
      const lit = (id: string) => (selected ? id === selected || focus!.has(id) : highlighted.size ? highlighted.has(id) : true);
      const visible = (n: SimNode) => !hiddenCategories.has(n.node.category);

      for (const l of links) {
        const s = l.source as SimNode;
        const t = l.target as SimNode;
        if (!visible(s) || !visible(t)) continue;
        const on = selected ? s.id === selected || t.id === selected : highlighted.size ? highlighted.has(s.id) && highlighted.has(t.id) : false;
        ctx.beginPath();
        ctx.moveTo(s.x!, s.y!);
        ctx.lineTo(t.x!, t.y!);
        if (on) {
          ctx.strokeStyle = l.kind === "topic" ? "rgba(0,124,146,0.8)" : "rgba(140,21,21,0.55)";
          ctx.lineWidth = 1.4 / view.k + 0.4;
        } else {
          ctx.strokeStyle = l.kind === "topic" ? "rgba(0,124,146,0.18)" : `rgba(22,23,29,${selected || highlighted.size ? 0.025 : 0.05 + Math.min(0.08, l.w * 0.01)})`;
          ctx.lineWidth = 0.6;
        }
        if (l.kind === "topic") ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const n of nodes) {
        if (!visible(n)) continue;
        const on = lit(n.id);
        ctx.beginPath();
        ctx.arc(n.x!, n.y!, n.r, 0, Math.PI * 2);
        ctx.globalAlpha = on ? 1 : 0.12;
        ctx.fillStyle = categoryColor(n.node.category);
        ctx.fill();
        if (n.node.impact.length >= 3 && on) {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = "#F2B33D";
          ctx.stroke();
        }
        if (n.id === selected || n === hover) {
          ctx.lineWidth = 2.5 / view.k;
          ctx.strokeStyle = "#16171D";
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // labels: big nodes, highlighted, selected neighborhood, and more as you zoom in
      ctx.font = `600 ${12.5 / view.k}px "Source Sans 3", system-ui, sans-serif`;
      ctx.textAlign = "center";
      const boxes: [number, number, number, number][] = [];
      const order = [...nodes].sort((a, b) => (b.id === selected ? 1 : 0) - (a.id === selected ? 1 : 0) || b.r - a.r);
      for (const n of order) {
        if (!visible(n)) continue;
        const on = lit(n.id);
        const show = n.id === selected || n === hover || (on && (selected || highlighted.size) && (n.r > 3.5 || highlighted.size < 40)) || (!selected && !highlighted.size && n.r * view.k > 9);
        if (!show) continue;
        const label = n.node.name.length > 34 ? n.node.name.slice(0, 32) + "…" : n.node.name;
        const tw = ctx.measureText(label).width;
        const th = 13 / view.k;
        const bx: [number, number, number, number] = [n.x! - tw / 2, n.y! - n.r - 4 / view.k - th, tw, th];
        const force = n.id === selected || n === hover;
        if (!force && boxes.some((b) => bx[0] < b[0] + b[2] && bx[0] + bx[2] > b[0] && bx[1] < b[1] + b[3] && bx[1] + bx[3] > b[1])) continue;
        boxes.push(bx);
        ctx.lineWidth = 3 / view.k;
        ctx.strokeStyle = "rgba(251,251,250,0.92)";
        ctx.strokeText(label, n.x!, n.y! - n.r - 4 / view.k);
        ctx.fillStyle = "#2E2D29";
        ctx.fillText(label, n.x!, n.y! - n.r - 4 / view.k);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    sim.on("tick", schedule);

    const toWorld = (cx: number, cy: number) => {
      const { view } = state.current;
      const rect = c.getBoundingClientRect();
      return { x: (cx - rect.left - rect.width / 2 - view.x) / view.k, y: (cy - rect.top - rect.height / 2 - view.y) / view.k };
    };
    const pick = (cx: number, cy: number) => {
      const p = toWorld(cx, cy);
      let best: SimNode | null = null;
      let bd = Infinity;
      for (const n of nodes) {
        if (state.current.hiddenCategories.has(n.node.category)) continue;
        const d = Math.hypot(n.x! - p.x, n.y! - p.y);
        if (d < n.r + 4 / state.current.view.k && d < bd) {
          best = n;
          bd = d;
        }
      }
      return best;
    };

    let drag: { x: number; y: number; vx: number; vy: number; moved: boolean; node: SimNode | null } | null = null;
    const down = (e: PointerEvent) => {
      const node = pick(e.clientX, e.clientY);
      drag = { x: e.clientX, y: e.clientY, vx: state.current.view.x, vy: state.current.view.y, moved: false, node };
      if (node) {
        node.fx = node.x;
        node.fy = node.y;
        sim.alphaTarget(0.15).restart();
      }
      c.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) {
        const h = pick(e.clientX, e.clientY);
        if (h !== state.current.hover) {
          state.current.hover = h;
          c.style.cursor = h ? "pointer" : "grab";
          schedule();
        }
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.node) {
        const p = toWorld(e.clientX, e.clientY);
        drag.node.fx = p.x;
        drag.node.fy = p.y;
      } else {
        state.current.view.x = drag.vx + dx;
        state.current.view.y = drag.vy + dy;
        schedule();
      }
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      if (drag.node) {
        drag.node.fx = null;
        drag.node.fy = null;
        sim.alphaTarget(0);
      }
      if (!drag.moved) onSelectRef.current(drag.node ? drag.node.id : null);
      drag = null;
      c.releasePointerCapture(e.pointerId);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view } = state.current;
      const rect = c.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;
      const k = Math.max(0.25, Math.min(5, view.k * Math.exp(-e.deltaY * 0.0015)));
      view.x = mx - ((mx - view.x) * k) / view.k;
      view.y = my - ((my - view.y) * k) / view.k;
      view.k = k;
      schedule();
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("wheel", wheel, { passive: false });
    const ro = new ResizeObserver(schedule);
    ro.observe(c);
    (c as unknown as { __redraw: () => void; __center: (id: string) => void }).__redraw = schedule;
    (c as unknown as { __center: (id: string) => void }).__center = (id: string) => {
      const n = nodes.find((x) => x.id === id);
      if (!n) return;
      const { view } = state.current;
      view.k = Math.max(view.k, 1.4);
      view.x = -n.x! * view.k;
      view.y = -n.y! * view.k;
      schedule();
    };
    return () => {
      sim.stop();
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("wheel", wheel);
    };
  }, [nodes, links, adj]);

  // Redraw when selection / highlight / filters change; center on a newly selected node.
  useEffect(() => {
    state.current.selected = selected;
    state.current.highlighted = highlighted;
    state.current.hiddenCategories = hiddenCategories;
    const c = canvas.current as unknown as { __redraw?: () => void; __center?: (id: string) => void } | null;
    if (selected) setTimeout(() => c?.__center?.(selected), 30);
    c?.__redraw?.();
  }, [selected, highlighted, hiddenCategories]);

  return (
    <div ref={wrap} style={{ position: "relative", width: "100%", height, borderRadius: 8, overflow: "hidden", background: "#FBFBFA", border: "1px solid rgba(55,53,47,0.1)" }}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block", cursor: "grab", touchAction: "none" }} />
      <div style={{ position: "absolute", left: 12, bottom: 10, font: "13px 'Source Sans 3', system-ui, sans-serif", color: "#6B6A66", pointerEvents: "none" }}>
        Scroll to zoom · drag to pan · click a dot · gold ring: offers 3+ kinds of student support
      </div>
    </div>
  );
}
