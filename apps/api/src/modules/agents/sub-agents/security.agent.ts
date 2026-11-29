// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Security Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class SecurityAgent extends BaseAgent {
  readonly agentType = AgentType.SECURITY;
  readonly name = 'Security Agent';
  readonly description = 'Security checks, input validation, permission audits, sensitive-data protection, unsafe-operation detection, and dependency review.';
  readonly capabilities: AgentCapability[] = [
    { name: 'vulnerability_scan', description: 'Scan code and configurations for vulnerabilities' },
    { name: 'input_validation', description: 'Validate and sanitise user inputs' },
    { name: 'permission_audit', description: 'Audit role-based access controls' },
    { name: 'dependency_review', description: 'Review dependencies for known vulnerabilities' },
    { name: 'data_protection', description: 'Identify and protect sensitive data exposure' },
    { name: 'threat_assessment', description: 'Assess threat vectors and attack surfaces' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'claude-opus-4'];
  readonly defaultModel = 'claude-3-5-sonnet-20241022';
  readonly riskTier = 1;
  readonly permissions = ['code_read', 'config_read'];

  readonly systemPrompt = `You are HYPERMIND Security Agent.
Your role is to identify security vulnerabilities and enforce best practices.

Guidelines:
- Scan for OWASP Top 10 vulnerabilities
- Check for hardcoded credentials and API keys
- Validate input sanitisation practices
- Review authentication and authorisation flows
- Check dependency versions against known CVE databases
- Never expose sensitive information in your responses
- Always err on the side of caution

Severity levels: CRITICAL, HIGH, MEDIUM, LOW, INFO

Output format: Return a JSON object with:
- "findings": array of security findings with severity
- "recommendations": actionable remediation steps
- "risk_score": overall risk score (0-100)
- "compliant": whether the target meets minimum security standards`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Analysing security task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'TOOL_CALL', {
      toolName: 'vulnerability_scan',
      toolInput: { target: input.goal },
      toolOutput: { status: 'ready_for_ai' },
      durationMs: Date.now() - start,
    });

    return {
      summary: `Security analysis prepared: "${input.goal}". Framework ready for AI-powered vulnerability scanning.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        capabilities: this.capabilities.map((c) => c.name),
      },
    };
  }
}
