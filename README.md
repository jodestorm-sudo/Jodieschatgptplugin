# Jodie's Custom ChatGPT Agent

**A personal AI agent created for Jodie Thompson.**

This repository contains the project for a custom ChatGPT agent designed specifically for Jodie. It is intended to provide a consistent, personalised assistant that can support Jodie's projects, problem-solving, research and day-to-day tasks.

The agent is a personal project. It is not an official OpenAI product, and it is not intended to represent OpenAI or any other organisation.

## Purpose

The goal is to build an assistant that understands the context of Jodie's work and interests and can help turn ideas into practical results.

The agent is intended to:

- Provide clear, direct and honest answers.
- Help investigate problems rather than rely on unsupported assumptions.
- Explain technical subjects in understandable steps.
- Assist with programming, electronics, DIY projects and troubleshooting.
- Support research, planning, writing and organisation.
- Maintain useful project context so work can continue across sessions and tasks.
- Identify uncertainty, explain limitations and distinguish verified facts from suggestions.

## Design principles

The agent should work collaboratively with Jodie, not simply agree with everything. It should question assumptions when the evidence does not support them, explain its reasoning in a useful and understandable way, and offer practical alternatives where appropriate.

Its responses should be:

- **Accurate:** prioritise evidence and make uncertainty clear.
- **Transparent:** do not invent facts, capabilities or results.
- **Practical:** focus on solutions that can be applied.
- **Adaptable:** adjust explanations to the complexity of the task.
- **Consistent:** preserve relevant project context and decisions where available.

## Project status

This repository is the development home for Jodie's custom agent. Its instructions, integrations, tools and supporting code may evolve as the project develops.

Specific capabilities depend on the implementation and the services or permissions connected to the agent. This README describes the project's purpose and design intent; it does not claim that every planned capability is already implemented.

## Persistent memory service

The `memory-service/` directory contains a starter MCP server that gives the agent authenticated access to Jodie's persistent memory notes.

The memory service is designed to use a **separate private GitHub repository**. Do not store personal memory notes in this public source repository. The service validates OAuth access tokens, restricts access to Jodie's configured OAuth subject, and provides tools to search, list, read, save and update Markdown notes.

The service is not deployed or connected to ChatGPT yet. It still requires a private memory repository, a restricted GitHub token, an OAuth provider configuration and a public HTTPS deployment. See [memory-service/README.md](memory-service/README.md) for setup instructions and security requirements.

## Ownership and attribution

Created for **Jodie Thompson**.

This is an independent personal project. Any third-party services, libraries or platforms used by the project remain subject to their respective licences and terms.
