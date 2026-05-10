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
  const missedParts = [];

  // Thesis indicator presence (up to 50% of max)
  if (analysis.hasThesisIndicators.length >= 3) {
    score += maxScore * 0.5;
    evidenceParts.push(`Strong thesis signalling: found ${analysis.hasThesisIndicators.length} explicit indicators — "${analysis.hasThesisIndicators.slice(0, 3).join('", "')}".`);
  } else if (analysis.hasThesisIndicators.length === 2) {
    score += maxScore * 0.4;
    evidenceParts.push(`Two thesis indicators detected: "${analysis.hasThesisIndicators.join('", "')}".`);
    missedParts.push('Add a third explicit statement such as "This paper argues…" or "The central claim is…" to signal the thesis unambiguously.');
  } else if (analysis.hasThesisIndicators.length === 1) {
    score += maxScore * 0.25;
    evidenceParts.push(`Only one thesis indicator found: "${analysis.hasThesisIndicators[0]}".`);
    missedParts.push('A strong thesis needs at minimum two explicit markers. Consider opening with "This essay argues [X] because [Y]" and restating it in the conclusion.');
  } else {
    evidenceParts.push('No thesis indicator keywords were found in the text (looked for: argue, claim, thesis, contend, propose, assert, demonstrate, this paper, this essay).');
    missedParts.push('Missing: a clear thesis statement. Add a sentence in the introduction that states your position — e.g., "This paper argues that [position] because [reason 1] and [reason 2]."');
  }

  // Substantive introduction (up to 20%)
  if (analysis.firstParagraph.length > 300) {
    score += maxScore * 0.2;
    evidenceParts.push(`Opening paragraph is well-developed (${analysis.firstParagraph.length} chars).`);
  } else if (analysis.firstParagraph.length > 100) {
    score += maxScore * 0.1;
    evidenceParts.push(`Opening paragraph is present but brief (${analysis.firstParagraph.length} chars).`);
    missedParts.push('Expand the introduction to at least 150 words — include background context, the contested issue, and your thesis.');
  } else {
    missedParts.push('The introduction paragraph is too thin. It should provide context for the reader and end with your thesis claim.');
  }

  // Adequate word count (up to 15%)
  if (analysis.wordCount >= 700) {
    score += maxScore * 0.15;
  } else if (analysis.wordCount >= 400) {
    score += maxScore * 0.08;
    missedParts.push(`Word count is ${analysis.wordCount} — aim for at least 700 words to develop the thesis fully across multiple body paragraphs.`);
  } else {
    missedParts.push(`At only ${analysis.wordCount} words the paper is too short to develop a thesis. Minimum recommended length is 700 words.`);
  }

  // Paragraph development (up to 15%)
  if (analysis.paragraphCount >= 4) {
    score += maxScore * 0.15;
    evidenceParts.push(`${analysis.paragraphCount} paragraphs provide adequate structure to develop the thesis.`);
  } else {
    missedParts.push(`Only ${analysis.paragraphCount} paragraph(s) found. A thesis-driven essay typically needs at least 4 (intro, 2+ body, conclusion) to substantiate the central claim.`);
  }

  score = Math.min(Math.round(score), maxScore);
  const confidence = Math.min(0.55 + analysis.hasThesisIndicators.length * 0.1, 0.92);

  const feedback = missedParts.length > 0
    ? `To improve this score: ${missedParts.join(' | ')}`
    : 'Excellent thesis — the central argument is explicitly stated, well-positioned in the introduction, and supported by adequate development throughout the paper.';

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback,
    confidence: Math.round(confidence * 100) / 100,
  };
}

function scoreArgumentation(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const missedParts = [];

  const argKeywords = ['because', 'therefore', 'however', 'moreover', 'furthermore', 'consequently', 'thus', 'hence', 'although', 'nevertheless', 'in contrast', 'on the other hand'];

  // Logical connectors (up to 40%)
  if (analysis.argCount >= 6) {
    score += maxScore * 0.4;
    evidenceParts.push(`Excellent logical flow — ${analysis.argCount} argumentative connectors detected (e.g., "therefore", "however", "consequently").`);
  } else if (analysis.argCount >= 3) {
    score += maxScore * 0.25;
    evidenceParts.push(`${analysis.argCount} argumentative connectors found — adequate but not extensive.`);
    missedParts.push(`You used ${analysis.argCount} logical connectors; aim for 6+ to strengthen causal reasoning. Missing connectors to try: ${argKeywords.filter(k => true).slice(0, 4).join(', ')}.`);
  } else if (analysis.argCount >= 1) {
    score += maxScore * 0.1;
    evidenceParts.push(`${analysis.argCount} logical connector(s) found — argumentation is sparse.`);
    missedParts.push(`Only ${analysis.argCount} logical connector found. Each body paragraph should contain at least one of: "because", "therefore", "however", "consequently", "furthermore" to establish a clear reasoning chain.`);
  } else {
    evidenceParts.push('No argumentative connectors detected. The text lacks explicit logical reasoning chains.');
    missedParts.push('Missing: logical connectors entirely. Structure each argument as: [Claim] + "because" + [Reason] + "therefore" + [Conclusion]. Without these, claims appear unsupported.');
  }

  // Paragraph development (up to 30%)
  if (analysis.paragraphCount >= 5) {
    score += maxScore * 0.3;
    evidenceParts.push(`${analysis.paragraphCount} paragraphs — suggests multiple distinct arguments are developed.`);
  } else if (analysis.paragraphCount >= 3) {
    score += maxScore * 0.18;
    evidenceParts.push(`${analysis.paragraphCount} paragraphs found — some argument development present.`);
    missedParts.push(`Add more body paragraphs (target 5+). Each paragraph should advance one argument: state the claim, provide evidence, explain why it supports your thesis.`);
  } else {
    missedParts.push(`Only ${analysis.paragraphCount} paragraph(s) — arguments are underdeveloped. Each argument deserves its own paragraph with claim, evidence, and analysis.`);
  }

  // Sentence complexity (up to 30%)
  if (analysis.avgSentenceLength > 14 && analysis.avgSentenceLength < 28) {
    score += maxScore * 0.3;
    evidenceParts.push(`Avg. sentence length of ${Math.round(analysis.avgSentenceLength)} words is ideal for complex academic argumentation.`);
  } else if (analysis.avgSentenceLength >= 10) {
    score += maxScore * 0.15;
    evidenceParts.push(`Avg. sentence length is ${Math.round(analysis.avgSentenceLength)} words — slightly outside the optimal 14–28 word range.`);
    missedParts.push(`Average sentence length is ${Math.round(analysis.avgSentenceLength)} words. Academic arguments benefit from sentence variety — mix shorter punchy claims (10–14 words) with longer analytical sentences (20–28 words).`);
  } else {
    missedParts.push(`Sentences average only ${Math.round(analysis.avgSentenceLength)} words — too short for nuanced argumentation. Develop each point with fuller reasoning rather than brief assertions.`);
  }

  score = Math.min(Math.round(score), maxScore);
  const confidence = Math.min(0.5 + analysis.argCount * 0.05, 0.88);

  const feedback = missedParts.length > 0
    ? `To earn a higher score: ${missedParts.join(' | ')}`
    : 'Strong argumentation — logical connectors link claims to evidence effectively, and arguments are well-developed across multiple paragraphs.';

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback,
    confidence: Math.round(confidence * 100) / 100,
  };
}

function scoreEvidence(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const missedParts = [];

  // Citations (up to 40%)
  if (analysis.citations >= 5) {
    score += maxScore * 0.4;
    evidenceParts.push(`${analysis.citations} citation(s) detected — well-cited paper.`);
  } else if (analysis.citations >= 3) {
    score += maxScore * 0.3;
    evidenceParts.push(`${analysis.citations} citation(s) found — good but could be stronger.`);
    missedParts.push(`You have ${analysis.citations} citations; aim for 5+ to show breadth of research. Each major claim in a body paragraph should be backed by at least one source.`);
  } else if (analysis.citations >= 1) {
    score += maxScore * 0.15;
    evidenceParts.push(`${analysis.citations} citation(s) found — significantly under-cited for an academic paper.`);
    missedParts.push(`Only ${analysis.citations} citation(s) detected. Academic papers require at minimum 3–5 credible sources. Format: Author (Year) or (Author, Year) or [n] footnote style.`);
  } else {
    evidenceParts.push('No citations detected (scanned for APA, MLA, and numeric bracket patterns).');
    missedParts.push('Missing: all citations. Every factual claim needs a source. Add at least 3–5 references in the format (Author, Year) or footnotes. Without citations, claims are treated as opinion rather than evidence.');
  }

  // Evidence-presenting language (up to 35%)
  const evidenceKeywords = ['according to', 'research shows', 'studies indicate', 'evidence suggests', 'data shows', 'for example', 'for instance', 'specifically'];
  if (analysis.evidenceCount >= 4) {
    score += maxScore * 0.35;
    evidenceParts.push(`${analysis.evidenceCount} evidence-presenting phrases used ("according to", "for example", etc.).`);
  } else if (analysis.evidenceCount >= 2) {
    score += maxScore * 0.2;
    evidenceParts.push(`${analysis.evidenceCount} evidence-presenting phrases found — more needed.`);
    missedParts.push(`Use more evidence-presenting language. Add phrases like: "According to [Author], …", "Research indicates that …", "For example, …", "Specifically, …" before citing evidence.`);
  } else if (analysis.evidenceCount === 1) {
    score += maxScore * 0.08;
    missedParts.push(`Only 1 evidence phrase detected. Each body paragraph should introduce evidence explicitly: "For example, [Author] (Year) found that …", or "Evidence suggests that …"`);
  } else {
    missedParts.push(`No evidence-presenting phrases found. Never drop a quote or statistic without an introductory phrase. Use: "According to …", "As [Author] notes …", "Data from [study] shows …"`);
  }

  // Word count (up to 25%)
  if (analysis.wordCount >= 900) {
    score += maxScore * 0.25;
  } else if (analysis.wordCount >= 600) {
    score += maxScore * 0.15;
    missedParts.push(`Paper is ${analysis.wordCount} words — evidence development requires more depth. Aim for 900+ words to adequately discuss each piece of evidence.`);
  } else {
    missedParts.push(`At ${analysis.wordCount} words there is insufficient space to develop evidence properly. Expand each citation into a full discussion: quote or paraphrase → explain → connect to thesis.`);
  }

  score = Math.min(Math.round(score), maxScore);
  const confidence = Math.min(0.45 + analysis.citations * 0.08 + analysis.evidenceCount * 0.04, 0.92);

  const feedback = missedParts.length > 0
    ? `To earn a higher score: ${missedParts.join(' | ')}`
    : 'Excellent use of evidence — the paper is well-cited, uses evidence-presenting language effectively, and integrates sources to support every major claim.';

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback,
    confidence: Math.round(confidence * 100) / 100,
  };
}

function scoreStructure(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const missedParts = [];

  // Introduction (up to 20%)
  if (analysis.hasIntroduction && analysis.firstParagraph.length > 200) {
    score += maxScore * 0.2;
    evidenceParts.push('Substantive introduction paragraph present.');
  } else if (analysis.hasIntroduction) {
    score += maxScore * 0.1;
    evidenceParts.push('Introduction paragraph found but is brief.');
    missedParts.push('Expand the introduction: it should (1) hook the reader, (2) provide background, (3) state the thesis — ideally 150–200 words.');
  } else {
    missedParts.push('No identifiable introduction. Begin with a paragraph that introduces the topic and ends with your thesis statement.');
  }

  // Conclusion (up to 20%)
  if (analysis.hasConclusion) {
    score += maxScore * 0.2;
    evidenceParts.push('Conclusion section identified (contains "in conclusion", "to summarize", or similar).');
  } else {
    missedParts.push('Missing: a conclusion. Add a final paragraph starting with "In conclusion, …" or "To summarize, …" that restates your thesis and synthesises the main arguments — do not introduce new points here.');
  }

  // Body paragraph count (up to 25%)
  if (analysis.paragraphCount >= 5) {
    score += maxScore * 0.25;
    evidenceParts.push(`${analysis.paragraphCount} paragraphs — strong structural division with sufficient body development.`);
  } else if (analysis.paragraphCount >= 3) {
    score += maxScore * 0.15;
    evidenceParts.push(`${analysis.paragraphCount} paragraphs detected — at minimum present but lean.`);
    missedParts.push(`Only ${analysis.paragraphCount} paragraphs. Aim for at least 5 (introduction + 3 body paragraphs + conclusion). Each body paragraph should follow the P-E-E pattern: Point → Evidence → Explanation.`);
  } else {
    missedParts.push(`${analysis.paragraphCount} paragraph(s) found — the paper is not structured into distinct sections. Break your writing into clear paragraphs with blank lines between each.`);
  }

  // Transition words (up to 20%)
  const transitionWords = ['first', 'second', 'third', 'finally', 'next', 'additionally', 'in addition', 'lastly'];
  if (analysis.transitionCount >= 4) {
    score += maxScore * 0.2;
    evidenceParts.push(`${analysis.transitionCount} transition words/phrases guide the reader through the argument.`);
  } else if (analysis.transitionCount >= 2) {
    score += maxScore * 0.1;
    evidenceParts.push(`${analysis.transitionCount} transition words found.`);
    missedParts.push(`Only ${analysis.transitionCount} transition words found. Use at least 4 to link paragraphs: "First, …", "Building on this, …", "In addition, …", "Finally, …" signal the reader where they are in your argument.`);
  } else {
    missedParts.push(`No or very few transition words detected. Add signposting at the start of each body paragraph (e.g., "Secondly, …", "Furthermore, …", "By contrast, …") so the reader can follow your structure.`);
  }

  // Word count (up to 15%)
  if (analysis.wordCount >= 600) {
    score += maxScore * 0.15;
  } else {
    missedParts.push(`At ${analysis.wordCount} words, the paper is too short to demonstrate proper structure. Each structural section (intro, body x3, conclusion) needs adequate development.`);
  }

  score = Math.min(Math.round(score), maxScore);

  const feedback = missedParts.length > 0
    ? `To earn a higher score: ${missedParts.join(' | ')}`
    : 'Well-structured paper — introduction, body paragraphs, and conclusion are all present with effective transitions guiding the reader throughout.';

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback,
    confidence: 0.72,
  };
}

function scoreLanguage(criterion, analysis) {
  const maxScore = criterion.max_score;
  let score = 0;
  const evidenceParts = [];
  const missedParts = [];

  // Academic vocabulary (up to 30%)
  const academicPct = Math.round(analysis.academicTone * 100);
  if (analysis.academicTone > 0.2) {
    score += maxScore * 0.3;
    evidenceParts.push(`Academic vocabulary is strong — ${academicPct}% of words are 9+ characters (complex/technical terms).`);
  } else if (analysis.academicTone > 0.12) {
    score += maxScore * 0.18;
    evidenceParts.push(`Academic vocabulary is moderate — ${academicPct}% complex words.`);
    missedParts.push(`Vocabulary level is ${academicPct}% complex words; aim for 20%+. Replace everyday words with precise academic alternatives: "show" → "demonstrate", "big" → "substantial", "say" → "argue/contend/assert".`);
  } else {
    evidenceParts.push(`Vocabulary is largely informal — only ${academicPct}% of words are complex/technical.`);
    missedParts.push(`Academic writing requires precise vocabulary. Currently only ${academicPct}% of words qualify as complex. Avoid contractions (don't → do not), casual phrasing ("a lot" → "a considerable number"), and vague terms ("good" → "effective/beneficial").`);
  }

  // Sentence length variety (up to 30%)
  const avgLen = Math.round(analysis.avgSentenceLength);
  if (analysis.avgSentenceLength > 12 && analysis.avgSentenceLength < 24) {
    score += maxScore * 0.3;
    evidenceParts.push(`Average sentence length of ${avgLen} words is in the optimal range for academic writing.`);
  } else if (analysis.avgSentenceLength >= 8 && analysis.avgSentenceLength <= 30) {
    score += maxScore * 0.18;
    evidenceParts.push(`Avg. sentence length is ${avgLen} words — slightly outside the ideal 12–24 word range.`);
    if (analysis.avgSentenceLength >= 24) {
      missedParts.push(`Sentences average ${avgLen} words — too long. Long sentences are hard to follow. Split complex sentences using a full stop, or use a semicolon to separate two related ideas.`);
    } else {
      missedParts.push(`Sentences average ${avgLen} words — too short for academic depth. Combine related short sentences using connectors: "…, which suggests that …", "…; consequently, …".`);
    }
  } else {
    missedParts.push(`Extreme sentence length (${avgLen} words avg) hurts readability. Optimal academic sentences are 12–24 words, mixing shorter punchy statements with longer analytical ones.`);
  }

  // Sentence count (up to 20%)
  if (analysis.sentenceCount >= 15) {
    score += maxScore * 0.2;
    evidenceParts.push(`${analysis.sentenceCount} sentences — sufficient for developed writing.`);
  } else if (analysis.sentenceCount >= 8) {
    score += maxScore * 0.1;
    missedParts.push(`Only ${analysis.sentenceCount} sentences found. Academic papers need more developed prose — each paragraph should contain 5–8 full sentences (claim + evidence + analysis + link to thesis).`);
  } else {
    missedParts.push(`Only ${analysis.sentenceCount} sentences detected — this is far too brief. Expand each point into full explanatory sentences rather than bullet-like fragments.`);
  }

  // Base (up to 20%)
  if (analysis.wordCount > 300) {
    score += maxScore * 0.2;
  } else {
    missedParts.push(`Paper has only ${analysis.wordCount} words — too little text for language quality to be properly assessed. Write at least 500 words.`);
  }

  score = Math.min(Math.round(score), maxScore);

  const feedback = missedParts.length > 0
    ? `To earn a higher score: ${missedParts.join(' | ')}`
    : 'Excellent language quality — academic vocabulary, sentence variety, and overall clarity are all strong.';

  return {
    score,
    evidence: evidenceParts.join(' '),
    feedback,
    confidence: 0.58,
  };
}

function scoreGeneric(criterion, analysis) {
  const maxScore = criterion.max_score;
  const missedParts = [];

  const ratio = Math.min(analysis.wordCount / 1000, 1);
  const score = Math.round(maxScore * ratio * 0.7);

  if (analysis.wordCount < 400) {
    missedParts.push(`Paper is only ${analysis.wordCount} words — substantially more content is needed to score well on this criterion.`);
  }
  if (analysis.paragraphCount < 3) {
    missedParts.push('Insufficient paragraph structure detected. Organise content into clearly separated paragraphs.');
  }
  if (analysis.citations === 0) {
    missedParts.push('No citations found — support your points with references to credible sources.');
  }

  const feedback = missedParts.length > 0
    ? `Manual review recommended. Automated observations: ${missedParts.join(' | ')}`
    : `Paper length (${analysis.wordCount} words, ${analysis.paragraphCount} paragraphs) meets basic requirements — manual review advised for criterion-specific accuracy.`;

  return {
    score,
    evidence: `Automated scan: ${analysis.wordCount} words, ${analysis.sentenceCount} sentences, ${analysis.paragraphCount} paragraphs, ${analysis.citations} citation(s).`,
    feedback,
    confidence: 0.38,
  };
}

module.exports = { scoreSubmission };
