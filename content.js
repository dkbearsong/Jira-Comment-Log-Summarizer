function getTicketDetails() {
    // New method for getting ticket details via API
    const jiraKey = (window.location.href.match(/(?:\/issues\/|\/browse\/|selectedIssue=)([A-Z]+-\d+)/)?.[1]) || null;
    if (!jiraKey) return Promise.reject(new Error('Could not determine Jira ticket ID from URL.'));
    const apiUrl = window.location.origin + '/rest/api/3/issue/' + jiraKey;
    // Note: This requires the user to be logged in and have permission to view the issue.

    // Return a promise that resolves with the details. Uses user's credentials to access issue via API
    return fetch(apiUrl, {
        credentials: 'include',
        headers: { 'Accept': 'application/json' }
    })
        .then(async response => {
            // Log URL/status for debugging
            if (!response.ok) {
                const body = await response.text().catch(() => '<no body>');
                console.error('Jira API fetch failed:', {
                    url: response.url,
                    status: response.status,
                    statusText: response.statusText,
                    contentType: response.headers.get('content-type'),
                    bodySnippet: body.slice(0, 1000) // log a truncated body
                });
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            const details = {};
            details.commentData = (data.fields?.comment?.comments || []).map(c => ({
                author: c.author?.displayName,
                comment: (c.body?.content || []).map(part => part.content.map(p => p.text).join('')).join('\n'),
                timestamp: c.created
            }));
            return details;
        })
        .catch(error => {
            console.error('Error fetching data:', error);
            return { error: error.message };
        });

}


chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request && request.type === 'getTicketDetails') {
        getTicketDetails()
          .then(details => sendResponse(details))
          .catch(err => sendResponse({ error: err.message }));
        return true; // keep the message channel open for async sendResponse
    }
});