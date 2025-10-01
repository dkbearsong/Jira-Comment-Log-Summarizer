document.getElementById('summarizeBtn').addEventListener('click', () => {
    const resultDiv = document.getElementById('result');
    resultDiv.textContent = 'Summarizing...';
    resultDiv.innerHTML = '<div class="loader"></div>';

    // Get the user's API key. Prefer local storage; fall back to sync if not present.
    chrome.storage.local.get(['geminiApiKey'], (localRes) => {
        const storedKey = localRes?.geminiApiKey;
        if (storedKey) return onKey(storedKey);

        // fallback to sync
        chrome.storage.sync.get(['geminiApiKey'], ({ geminiApiKey }) => onKey(geminiApiKey));
    });

    // Main logic after we have the API key
    function onKey(geminiApiKey) {
        if (!geminiApiKey) {
            resultDiv.textContent = 'API key not set. Please set it in the options.';
            return;
        }

        // New method for getting ticket details via API


        // Ask content.js for ticket details  --DEPRECATED--
        chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
            if (!tab || !tab.id) {
                resultDiv.innerText = 'No active tab found.';
                return;
            }

            chrome.tabs.sendMessage(
                tab.id,
                { type: 'getTicketDetails' },
                async (res) => {
                    // If there's no receiver in the page, chrome.runtime.lastError will be set
                    if (chrome.runtime.lastError) {
                        resultDiv.innerText = 'Content script not available on this page. Please open a Jira issue page and try again.';
                        return;
                    }

                    if (!res || !res.commentData) {
                        resultDiv.innerText = 'Failed to retrieve ticket details.';
                        return;
                    }

                    try {
                        const summary = await getGeminiSummary(res, geminiApiKey);
                        resultDiv.innerText = summary;
                    } catch (error) {
                        // don't leak raw error details or the API key to the user interface
                        console.error('Error fetching summary (sanitized):', error?.message ?? error);

                        // If the HTTP status indicates auth problems, prompt the user to update the API key
                        if (error?.status === 401 || error?.status === 403 || /invalid|expired/i.test(error?.message || '')) {
                            resultDiv.innerHTML = '';
                            const p = document.createElement('div');
                            p.innerText = 'API key appears to be invalid or expired. Please update your API key.';
                            const btn = document.createElement('button');
                            btn.innerText = 'Update API Key';
                            btn.addEventListener('click', () => {
                                // open the options page where the user can update the API key
                                if (chrome.runtime.openOptionsPage) {
                                    chrome.runtime.openOptionsPage();
                                } else {
                                    window.open('options.html');
                                }
                            });
                            resultDiv.appendChild(p);
                            resultDiv.appendChild(btn);
                            return;
                        }

                        resultDiv.innerText = `Error fetching summary: ${error?.message ? 'See console for details.' : 'Failed to generate summary.'}`;
                    }
                }
            );
        });
    }
});


// Call Gemini API to get summary
async function getGeminiSummary(rawText, apiKey) {
    const max = 20000;
    const text = JSON.stringify(rawText).slice(0, max);
    const prompt = `Given the following comment log, return a concise summary of each comment in bullet point format, not exceeding two sentences for each summary. Include the Author and timestamp for the comment when available. Ignore any comments that appear to be coming from a bot or automation. Start each line with "- ":\n\n${text}`;

    // Use POST to your own proxy when possible. When calling the API directly, avoid logging the API key.
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const res = await fetch(url,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2 }
            })
        }
    );
    
    if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        const msg = errBody?.error?.message || 'API request failed';
        const err = new Error(msg);
        // Attach HTTP status so callers can detect auth problems (401/403)
        err.status = res.status;
        throw err;
    }

    const data = await res.json().catch(() => null);
    // avoid logging full response to console in production; log only a small hint
    if (!data) throw new Error('Empty response from the language model');
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? 'No summary.';
}

// Behavior for copying to clipboard
document.getElementById("copy-btn").addEventListener("click", () => {
    const txt = document.getElementById("result").innerText;
    if (!txt) return;

    navigator.clipboard.writeText(txt).then(() => {
        const copyBtn = document.getElementById("copy-btn");
        const old = copyBtn.textContent 
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = old), 1000);
    });
});