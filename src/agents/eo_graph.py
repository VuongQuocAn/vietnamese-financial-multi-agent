"""LangGraph orchestration for evidence obligations. Business state is request-local."""

from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from .eo_v2 import EvidenceObligationAgent, dump


class EOState(TypedDict, total=False):
    active: list
    feedback: str
    phase: str
    proposal: dict
    bound: list
    valid: list
    pending: dict
    original: dict
    previous: tuple
    guide: str
    join: dict
    more: bool
    search: bool
    prior: dict
    result: dict


class EOGraphAgent(EvidenceObligationAgent):
    def run(self):
        return self.run_graph()

    def run_graph(self, *, initialized=False):
        graph = StateGraph(EOState)

        def plan(state):
            self.initialize()
            return {"phase": "initial"}

        def evidence(state):
            self.prepare_evidence()
            return {"active": self.begin_answer()} if self.obligations else {}

        def join_plan(state):
            step = len(self.evidence_before_answer["checks"])
            guide = state["guide"] if step else self.mh_guide_for(state["active"])
            return {"join": self.plan_mh_join(state["active"], step, guide), "guide": guide}

        def join_search(state):
            return {"more": self.execute_mh_join(state["join"])}

        def ready(state):
            self.record_answer_context()
            feedback = self.mh_join_feedback() if self.route == "MH" else ""
            return {"feedback": feedback}

        def candidate(state):
            return {"proposal": self.reasoning(state["active"], state["feedback"])}

        def proof(state):
            bound, valid = self.bind_proposal(state["proposal"], state["active"])
            return {"bound": bound, "valid": valid}

        def verify(state):
            pending = self.verify_bound(
                state["proposal"], state["active"], state["bound"], state["valid"]
            )
            if self.route == "MH" and state["phase"] == "initial":
                repair, search = self.mh_repair_decision(pending)
                return {"pending": pending, "more": repair, "search": search}
            return {"pending": pending}

        def after_verdict(state):
            pending = state["pending"]
            if state["phase"] == "initial":
                if self.route == "MH":
                    return "mh_repair" if state["more"] else "final"
                return "recover" if self.can_recover(pending) else "final"
            if state["phase"] == "repair" and self.needs_context_gap(
                state["original"], state["proposal"], pending
            ):
                return "gap"
            return "finish"

        def recover(state):
            pending = state["pending"]
            return {
                "previous": self.start_recovery(pending),
                "original": pending,
                "phase": "repair",
                "active": list(pending),
                "feedback": dump(dict(pending=pending)),
            }

        def mh_repair(state):
            pending = state["pending"]
            prior, previous = self.start_mh_repair()
            return {
                "original": pending,
                "prior": prior,
                "previous": previous,
                "phase": "repair",
                "active": list(pending),
                "feedback": dump(dict(pending=pending, retrieval_allowed=state["search"])),
            }

        def supplement(state):
            self.recover(state["pending"])
            return {}

        def gap(state):
            pending, revised = state["pending"], state["proposal"]
            self.recover_context_gap(revised, pending)
            return {
                "phase": "gap",
                "active": list(pending),
                "feedback": dump(dict(pending=pending, missing=revised["missing"])),
            }

        def finish(state):
            if self.route == "MH":
                self.finish_mh_revision(state["prior"], state["proposal"])
            self.finish_recovery(state["original"], *state["previous"])
            return {}

        def after_evidence(state):
            if not self.obligations:
                return "final"
            return "join_plan" if self.route == "MH" else "ready"

        for name, step in (
            ("plan", plan),
            ("evidence", evidence),
            ("candidate", candidate),
            ("proof", proof),
            ("verify", verify),
            ("recover", recover),
            ("gap", gap),
            ("finish", finish),
            ("join_plan", join_plan),
            ("join_search", join_search),
            ("ready", ready),
            ("mh_repair", mh_repair),
            ("supplement", supplement),
            ("final", lambda state: {"result": self.snapshot()}),
        ):
            graph.add_node(name, step)
        graph.add_edge(START, "evidence" if initialized else "plan")
        graph.add_edge("plan", "evidence")
        graph.add_conditional_edges("evidence", after_evidence)
        graph.add_conditional_edges(
            "candidate", lambda s: "proof" if s["phase"] == "initial" or s["proposal"] else "finish"
        )
        graph.add_edge("proof", "verify")
        graph.add_conditional_edges("verify", after_verdict)
        graph.add_edge("recover", "candidate")
        graph.add_edge("gap", "candidate")
        graph.add_edge("finish", "final")
        graph.add_conditional_edges(
            "join_plan", lambda s: "join_search" if s["join"]["actions"] else "ready"
        )
        graph.add_conditional_edges(
            "join_search", lambda s: "join_plan" if s["more"] and s["join"]["step"] < self.mh_join_limit else "ready"
        )
        graph.add_edge("ready", "candidate")
        graph.add_conditional_edges(
            "mh_repair", lambda s: "supplement" if s["search"] else "candidate"
        )
        graph.add_edge("supplement", "candidate")
        graph.add_edge("final", END)

        path = []
        for update in graph.compile().stream({"phase": "initial"}, stream_mode="updates"):
            name, values = next(iter(update.items()))
            path.append(name)
            if name == "final":
                result = values["result"]
        result["graph_path"] = path
        return result


class HybridAgent(EOGraphAgent):
    """Keep the original coordinator and specialize only confirmed compound results."""

    def execution_route(self, route, goals):
        self.original_goals = goals
        return super().execution_route(route, goals)

    def run(self):
        self.initialize()
        return self.run_initialized()

    def run_initialized(self):
        goals = getattr(self, "original_goals", [])
        if (
            self.obligations
            and self.route in {"NR", "SH"}
            and (len(goals) > 1 or sum(len(g["requirements"]) for g in goals) > 1)
        ):
            result = self.project_outputs(goals)
            if result is not None:
                return result
        return self.run_graph(initialized=True)

    def output_executor(self):
        from .qa_v2 import OutputExecutor

        return OutputExecutor(self)

    def project_outputs(self, goals):
        from . import qa_v2_contracts as contracts

        executor = self.output_executor()
        executor.calls = self.calls
        executor.events = self.events
        selected = list(self.workspace.active)
        plan = executor.call(
            "coordinator",
            contracts.COORDINATOR + "\nTriển khai original_obligations thành đầu ra của câu gốc. "
            "Giữ filing đã chọn. Nếu chỉ hỏi một kết quả dù cần nhiều nguồn, trả obligations rỗng.",
            dict(
                question=self.question,
                fixed=selected,
                options=self.workspace.filings_context(),
                original_obligations=goals,
            ),
            contracts.PLAN,
        )
        self.calls = executor.calls
        self.events.append(dict(event="output_projection", original=goals, plan=plan))
        if sum(len(e["outputs"]) for e in plan.get("obligations", [])) < 2:
            return None
        try:
            if set(plan["filings"]) != set(selected):
                raise ValueError("projection_changed_filing")
            executor.load_plan(dict(plan, route=self.route))
        except ValueError as error:
            self.events.append(dict(event="projection_rejected", issue=str(error)))
            return None
        return executor.run()
