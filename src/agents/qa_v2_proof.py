"""Describe an executed calculation using its actual source labels and exact AST."""

import ast


def statement(proof: dict, label: str = "") -> str:
    cache = {}

    def expression(item):
        key = item.get("id", id(item))
        if key in cache:
            return cache[key]

        def describe(node):
            if isinstance(node, ast.Name):
                operand = item["operands"][node.id]
                prior = operand.get("derived_from")
                if prior and "expression" in prior and "operands" in prior:
                    return expression(prior)
                label = " ".join(str(operand["label"]).split())
                column = " ".join(str(operand["column"]).split())
                return "«" + label + ("; " + column if column else "") + "»"
            if isinstance(node, ast.Constant):
                return ast.get_source_segment(item["expression"], node)
            if isinstance(node, ast.BinOp):
                operator = {ast.Add: "+", ast.Sub: "−", ast.Mult: "×", ast.Div: "÷", ast.Pow: "^"}[
                    type(node.op)
                ]
                return "(" + describe(node.left) + " " + operator + " " + describe(node.right) + ")"
            if isinstance(node, ast.UnaryOp):
                return (
                    "("
                    + ("−" if isinstance(node.op, ast.USub) else "+")
                    + describe(node.operand)
                    + ")"
                )
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                return node.func.id + "(" + ", ".join(describe(n) for n in node.args) + ")"
            raise ValueError("unsupported_verified_expression")

        node = ast.parse(item["expression"], mode="eval").body
        result = describe(node)
        if (
            item is proof
            and label
            and isinstance(node, ast.Name)
            and not item["operands"][node.id].get("derived_from")
        ):
            result = label + ": " + result
        cache[key] = result
        return result

    return expression(proof) + " = " + proof["display"]
