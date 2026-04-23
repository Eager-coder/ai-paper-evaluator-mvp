/**
 * Mock Scoring Engine
 * 
 * Simulates LLM-based paper evaluation using rule-based text analysis.
 * In production, this would call OpenAI/Claude API with structured prompts.
 * 
 * The mock engine analyzes:
 * - Text length and word count
 * - Paragraph structure
 * - Keyword presence for academic writing
 * - Citation patterns
 * - Sentence variety
 */

function scoreSubmission(paperText, criteria) {
  const analysis = analyzeText(paperText);
  const scores = [];

  for (const criterion of criteria) {
    const result = scoreCriterion(criterion, analysis);
    scores.push({
      criterionId: criterion.id,
      criterionName: criterion.name,
      aiScore: result.score,
      maxScore: criterion.max_score,
      evidence: result.evidence,
      feedback: result.feedback,
      confidence: result.confidence,
    });
  }

  return scores;
}

function analyzeText(text) {
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);

  // Check for thesis indicators
  const thesisKeywords = ['argue', 'claim', 'thesis', 'contend', 'propose', 'assert', 'demonstrate', 'this paper', 'this essay', 'the purpose'];
  const hasThesisIndicators = thesisKeywords.filter(k => text.toLowerCase().includes(k));

  // Check for argumentation keywords
  const argKeywords = ['because', 'therefore', 'however', 'moreover', 'furthermore', 'consequently', 'thus', 'hence', 'although', 'nevertheless', 'in contrast', 'on the other hand'];
  const argCount = argKeywords.filter(k => text.toLowerCase().includes(k)).length;

  // Check for evidence/citation patterns
  const citationPattern = /\([^)]*\d{4}[^)]*\)|(\[\d+\])|(".*?")/g;
  const citations = (text.match(citationPattern) || []).length;
  const evidenceKeywords = ['according to', 'research shows', 'studies indicate', 'evidence suggests', 'data shows', 'for example', 'for instance', 'specifically'];
  const evidenceCount = evidenceKeywords.filter(k => text.toLowerCase().includes(k)).length;

  // Check structure
  const hasIntroduction = paragraphs.length >= 1;
  const hasConclusion = text.toLowerCase().includes('in conclusion') || text.toLowerCase().includes('to summarize') || text.toLowerCase().includes('in summary') || text.toLowerCase().includes('to conclude');
  const transitionWords = ['first', 'second', 'third', 'finally', 'next', 'additionally', 'in addition', 'lastly'];
  const transitionCount = transitionWords.filter(k => text.toLowerCase().includes(k)).length;

  // Language quality approximation
  const avgSentenceLength = words.length / Math.max(sentences.length, 1);
  const longWords = words.filter(w => w.length > 8).length;
  const academicTone = longWords / Math.max(words.length, 1);

  return {
    wordCount: words.length,
    sentenceCount: sentences.length,
    paragraphCount: paragraphs.length,
    avgSentenceLength,
    hasThesisIndicators,
    argCount,
    citations,
    evidenceCount,
    hasIntroduction,
    hasConclusion,
    transitionCount,
    academicTone,
    firstParagraph: paragraphs[0] || '',
    lastParagraph: paragraphs[paragraphs.length - 1] || '',
  };
}

function scoreCriterion(criterion, analysis) {
  const name = criterion.name.toLowerCase();

  if (name.includes('thesis')) {
    return scoreThesis(criterion, analysis);
  } else if (name.includes('argument') || name.includes('analysis')) {
    return scoreArgumentation(criterion, analysis);
  } else if (name.includes('evidence')) {
    return scoreEvidence(criterion, analysis);
  } else if (name.includes('structure') || name.includes('organization')) {
    return scoreStructure(criterion, analysis);
  } else if (name.includes('language') || name.includes('grammar')) {
    return scoreLanguage(criterion, analysis);
  }

  // Generic scoring fallback
  return scoreGeneric(criterion, analysis);
}

function scoreThesis(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const feedbackParts = [];

  if (analysis.hasThesisIndicators.length >= 2) {
    score += maxScore * 0.5;
    evidenceParts.push(`Thesis indicators found: "${analysis.hasThesisIndicators.join('", "')}".`);
  } else if (analysis.hasThesisIndicators.length === 1) {
    score += maxScore * 0.3;
    evidenceParts.push(`One thesis indicator found: "${analysis.hasThesisIndicators[0]}".`);
    feedbackParts.push('Consider making your thesis statement more explicit and arguable.');
  } else {
    evidenceParts.push('No clear thesis indicators found in the text.');
    feedbackParts.push('Your paper needs a clear, focused thesis statement, typically in the introduction paragraph.');
  }

  if (analysis.firstParagraph.length > 100) {
    score += maxScore * 0.2;
    evidenceParts.push('Introduction paragraph is substantive.');
  }

  if (analysis.wordCount > 500) {
    score += maxScore * 0.15;
  }

  if (analysis.paragraphCount >= 3) {
    score += maxScore * 0.15;
  }

  score = Math.min(Math.round(score), maxScore);
  const confidence = Math.min(0.6 + (analysis.hasThesisIndicators.length * 0.1), 0.9);

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback: feedbackParts.length > 0 ? feedbackParts.join(' ') : 'Good thesis clarity — the main argument is identifiable.',
    confidence: Math.round(confidence * 100) / 100,
  };
}

function scoreArgumentation(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const feedbackParts = [];

  if (analysis.argCount >= 5) {
    score += maxScore * 0.4;
    evidenceParts.push(`Strong use of argumentative connectors (${analysis.argCount} found).`);
  } else if (analysis.argCount >= 2) {
    score += maxScore * 0.25;
    evidenceParts.push(`Some argumentative connectors found (${analysis.argCount}).`);
    feedbackParts.push('Strengthen your arguments by using more logical connectors (e.g., "therefore", "however", "consequently").');
  } else {
    feedbackParts.push('The paper lacks clear logical argumentation. Use connectors to build reasoning chains.');
  }

  if (analysis.paragraphCount >= 4) {
    score += maxScore * 0.3;
    evidenceParts.push(`Multiple paragraphs (${analysis.paragraphCount}) suggest developed arguments.`);
  }

  if (analysis.avgSentenceLength > 12 && analysis.avgSentenceLength < 30) {
    score += maxScore * 0.3;
    evidenceParts.push('Sentence length appropriate for academic argumentation.');
  }

  score = Math.min(Math.round(score), maxScore);
  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback: feedbackParts.length > 0 ? feedbackParts.join(' ') : 'Arguments are logically developed with good use of reasoning.',
    confidence: Math.round((0.5 + analysis.argCount * 0.05) * 100) / 100,
  };
}

function scoreEvidence(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const feedbackParts = [];

  if (analysis.citations >= 3) {
    score += maxScore * 0.4;
    evidenceParts.push(`${analysis.citations} citation(s) detected in the text.`);
  } else if (analysis.citations >= 1) {
    score += maxScore * 0.2;
    evidenceParts.push(`${analysis.citations} citation(s) found — consider adding more.`);
    feedbackParts.push('Include more citations to strengthen your claims with external evidence.');
  } else {
    feedbackParts.push('No citations detected. Academic papers require evidence from credible sources.');
  }

  if (analysis.evidenceCount >= 3) {
    score += maxScore * 0.35;
    evidenceParts.push('Evidence-presenting language used effectively.');
  } else if (analysis.evidenceCount >= 1) {
    score += maxScore * 0.2;
    feedbackParts.push('Use more evidence-presenting phrases (e.g., "according to", "research shows").');
  }

  if (analysis.wordCount > 800) {
    score += maxScore * 0.25;
  }

  score = Math.min(Math.round(score), maxScore);
  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback: feedbackParts.length > 0 ? feedbackParts.join(' ') : 'Good use of evidence and citations to support claims.',
    confidence: Math.round((0.45 + analysis.citations * 0.08) * 100) / 100,
  };
}

function scoreStructure(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const feedbackParts = [];

  if (analysis.hasIntroduction) {
    score += maxScore * 0.2;
    evidenceParts.push('Introduction paragraph present.');
  }

  if (analysis.hasConclusion) {
    score += maxScore * 0.2;
    evidenceParts.push('Conclusion section identified.');
  } else {
    feedbackParts.push('Add a clear conclusion that summarizes your main arguments.');
  }

  if (analysis.paragraphCount >= 4) {
    score += maxScore * 0.25;
    evidenceParts.push(`Paper has ${analysis.paragraphCount} paragraphs — good structural division.`);
  } else {
    feedbackParts.push('Consider breaking your text into more paragraphs for better readability.');
  }

  if (analysis.transitionCount >= 3) {
    score += maxScore * 0.2;
    evidenceParts.push(`${analysis.transitionCount} transition words/phrases found.`);
  } else {
    feedbackParts.push('Use more transition words (e.g., "first", "additionally", "finally") to guide the reader.');
  }

  if (analysis.wordCount >= 500) {
    score += maxScore * 0.15;
  }

  score = Math.min(Math.round(score), maxScore);
  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback: feedbackParts.length > 0 ? feedbackParts.join(' ') : 'Well-structured paper with clear organization.',
    confidence: 0.7,
  };
}

function scoreLanguage(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const feedbackParts = [];

  if (analysis.academicTone > 0.15) {
    score += maxScore * 0.3;
    evidenceParts.push('Academic vocabulary level is appropriate.');
  } else {
    feedbackParts.push('Consider using more precise, academic vocabulary.');
  }

  if (analysis.avgSentenceLength > 10 && analysis.avgSentenceLength < 25) {
    score += maxScore * 0.3;
    evidenceParts.push(`Average sentence length (${Math.round(analysis.avgSentenceLength)} words) is within good range.`);
  } else if (analysis.avgSentenceLength >= 25) {
    score += maxScore * 0.15;
    feedbackParts.push('Some sentences are too long. Consider breaking them for clarity.');
  } else {
    feedbackParts.push('Sentences are quite short. Vary sentence length for better academic writing.');
  }

  if (analysis.sentenceCount >= 10) {
    score += maxScore * 0.2;
  }

  // Base score for having text
  if (analysis.wordCount > 200) {
    score += maxScore * 0.2;
  }

  score = Math.min(Math.round(score), maxScore);
  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback: feedbackParts.length > 0 ? feedbackParts.join(' ') : 'Good language quality with appropriate academic tone.',
    confidence: 0.55,
  };
}

function scoreGeneric(criterion, analysis) {
  const maxScore = criterion.max_score;
  const ratio = Math.min(analysis.wordCount / 1000, 1);
  const score = Math.round(maxScore * ratio * 0.7);
  return {
    score,
    evidence: `Paper contains ${analysis.wordCount} words across ${analysis.paragraphCount} paragraphs.`,
    feedback: 'Review this criterion manually for a more accurate assessment.',
    confidence: 0.4,
  };
}

module.exports = { scoreSubmission };
