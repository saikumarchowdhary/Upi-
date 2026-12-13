import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { formatINR } from '../src/shared/types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface SanitizedFinancialSnapshot {
  walletBalancePaise: number;
  monthlyIncomePaise: number;
  totalSpentPaise: number;
  categoryTotalsPaise: Record<string, number>;
  budgets: Array<{ category: string; limitPaise: number; spentPaise: number }>;
  savingsGoals: Array<{ title: string; targetPaise: number; savedPaise: number; targetDate: string }>;
  recentTransactions: Array<{
    direction: string;
    amountPaise: number;
    merchant: string;
    category: string;
    status: string;
    date: string;
  }>;
}

function buildContextPrompt(snapshot: SanitizedFinancialSnapshot): string {
  const categoryLines = Object.entries(snapshot.categoryTotalsPaise)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, paise]) => `- ${cat}: ${formatINR(paise)}`)
    .join('\n');

  const budgetLines = snapshot.budgets.length
    ? snapshot.budgets
        .map((b) => `- ${b.category}: spent ${formatINR(b.spentPaise)} of ${formatINR(b.limitPaise)} limit`)
        .join('\n')
    : '- No monthly budgets set yet';

  const goalLines = snapshot.savingsGoals.length
    ? snapshot.savingsGoals
        .map((g) => `- ${g.title}: saved ${formatINR(g.savedPaise)} of ${formatINR(g.targetPaise)} (target ${g.targetDate})`)
        .join('\n')
    : '- No savings goals created yet';

  const txLines = snapshot.recentTransactions
    .slice(0, 15)
    .map((t) => `- ${t.date} | ${t.direction.toUpperCase()} | ${t.merchant} | ${t.category} | ${formatINR(t.amountPaise)} | ${t.status}`)
    .join('\n');

  return [
    'AUTHORIZED USER FINANCIAL SUMMARY (INR, synthetic/user-owned data only):',
    `Demo Wallet Balance: ${formatINR(snapshot.walletBalancePaise)}`,
    `Monthly Income: ${formatINR(snapshot.monthlyIncomePaise)}`,
    `Total Recorded Spending: ${formatINR(snapshot.totalSpentPaise)}`,
    '',
    'Spending by Category:',
    categoryLines || '- None recorded',
    '',
    'Monthly Budgets:',
    budgetLines,
    '',
    'Savings Goals:',
    goalLines,
    '',
    'Recent Transactions:',
    txLines || '- None recorded',
  ].join('\n');
}

export async function generateFinancialChatReply(
  question: string,
  snapshot: SanitizedFinancialSnapshot
): Promise<string> {
  const sanitizedQuestion = question.replace(/pin|otp|password|secret/gi, '[redacted]').trim().slice(0, 600);
  if (!sanitizedQuestion) {
    throw new Error('Please enter a valid financial question.');
  }

  const ai = getAiClient();
  const contextText = buildContextPrompt(snapshot);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${contextText}\n\nUser Question: ${sanitizedQuestion}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are the UPI SmartPay AI Money Manager assistant for Indian users. ' +
        'Answer strictly using the provided authorized user financial summary in Indian Rupees (₹). ' +
        'Be concise, helpful, and structured with exact INR numbers from the summary. ' +
        'Never invent transactions or balances not present in the context. ' +
        'Do not give regulated investment, stock-picking, lending, or creditworthiness advice. ' +
        'End with a brief one-line reminder that insights are informational only.',
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('The AI assistant returned an empty response. Please try again.');
  }
  return text;
}

export async function generateStructuredInsights(snapshot: SanitizedFinancialSnapshot) {
  const ai = getAiClient();
  const contextText = buildContextPrompt(snapshot);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${contextText}\n\nAnalyze the spending patterns, highlight top expense categories, recommend realistic monthly budget adjustments, and suggest practical savings improvements.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are the UPI SmartPay AI Money Manager analytics engine. ' +
        'Return accurate structured JSON derived strictly from the provided financial summary in INR. ' +
        'All monetary recommendations must be realistic integer paise amounts (100 paise = 1 INR). ' +
        'Informational guidance only; never give investment, lending, or creditworthiness advice.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: '2-3 sentence summary of monthly spending vs income.',
          },
          topCategory: {
            type: Type.STRING,
            description: 'Highest spending expense category name.',
          },
          recommendedMonthlySavingsPaise: {
            type: Type.INTEGER,
            description: 'Suggested realistic monthly savings target in integer paise.',
          },
          insights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
                category: { type: Type.STRING },
                impactLevel: { type: Type.STRING },
              },
              required: ['title', 'detail', 'category', 'impactLevel'],
            },
          },
        },
        required: ['summary', 'topCategory', 'recommendedMonthlySavingsPaise', 'insights'],
      },
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as {
    summary: string;
    topCategory: string;
    recommendedMonthlySavingsPaise: number;
    insights: Array<{ title: string; detail: string; category: string; impactLevel: 'high' | 'medium' | 'low' }>;
  };

  return {
    ...parsed,
    disclaimer: 'Informational AI summary based only on your recorded transactions. Not regulated financial advice.',
  };
}
