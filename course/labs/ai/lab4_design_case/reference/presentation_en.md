# Policy questions assistant: design in five minutes

## Problem
Agents and support staff lose time searching long policy documents for the same clauses. We propose an assistant that answers with the exact clause, or says it does not know.

## Solution
Retrieval-augmented generation over approved policy documents. Every answer must cite a clause. If no clause is found, the assistant refuses instead of guessing. It cannot change any record.

## What data engineering provides
Approved, versioned documents with an effective date, stable chunk ids, and access labels that apply at retrieval time.

## How we know it works
A golden set of 150 questions. We release only when recall at five is at least 0.9 and groundedness is at least 0.95, and we rerun the set on every change to the prompt, the model or the index.

## Risks and controls
A wrong answer about a cancellation right is the main risk, so legal reviews the golden set and low-confidence answers go to a person. Access is enforced before generation, and documents are treated as data, never as instructions.

## Cost and rollout
About 270 dollars a month at 20,000 requests, with illustrative prices and a monthly cap. We start in shadow mode, then the support team, then agents.

## Decision requested
Approve a four-week pilot with the support team.
