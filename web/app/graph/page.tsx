"use client";
import "./graph.css";
import dynamic from "next/dynamic";
const Graph = dynamic(() => import("@/components/graph-explorer"), {
  ssr: false,
  loading: () => (
    <p className="graph-loading" role="status">
      Đang mở trình khám phá 3D…
    </p>
  ),
});
export default function GraphPage() {
  return <Graph />;
}
