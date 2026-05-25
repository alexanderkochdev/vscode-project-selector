import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

/**
 * Represents a recent project entry.
 */
export interface RecentProject {
    name: string;
    path: string;
    timestamp: number;
}

const RECENT_PROJECTS_KEY = 'projectSelector.recentProjects';
const MAX_RECENT_PROJECTS = 100;

/**
 * Get recent projects from our own storage (globalState).
 * Falls back to scanning VS Code's storage.json if our list is empty.
 */
export function getRecentProjects(context: vscode.ExtensionContext, maxItems: number = 20): RecentProject[] {
    let projects = context.globalState.get<RecentProject[]>(RECENT_PROJECTS_KEY, []);

    // If empty, try to import from VS Code's own storage
    if (projects.length === 0) {
        const imported = importFromVSCodeStorage();
        if (imported.length > 0) {
            projects = imported;
            // Save for next time
            context.globalState.update(RECENT_PROJECTS_KEY, projects);
        }
    }

    // Filter out paths that no longer exist
    projects = projects.filter(p => {
        try {
            return fs.existsSync(p.path);
        } catch {
            return false;
        }
    });

    // Sort by most recent first, then limit
    projects.sort((a, b) => b.timestamp - a.timestamp);
    return projects.slice(0, maxItems);
}

/**
 * Try to import recent projects from VS Code's internal storage.
 */
function importFromVSCodeStorage(): RecentProject[] {
    const projects: RecentProject[] = [];
    const now = Date.now();

    try {
        // Try state.vscdb (SQLite) - we use a simple approach
        const appData = process.env.APPDATA;
        if (appData) {
            const stateDbPath = path.join(appData, 'Code', 'User', 'globalStorage', 'state.vscdb');
            if (fs.existsSync(stateDbPath)) {
                // Try to read recent projects from the SQLite DB
                // We use a simple binary search for the recent projects data
                const buffer = fs.readFileSync(stateDbPath);
                const content = buffer.toString('utf-8');
                
                // Look for recentlyOpenedPathsList in the raw content
                const regex = /"folderUri"\s*:\s*"file:\/\/([^"]+)"/g;
                let match;
                while ((match = regex.exec(content)) !== null) {
                    try {
                        let folderPath = decodeURIComponent(match[1]);
                        // Normalize Windows paths
                        if (process.platform === 'win32' && folderPath.startsWith('/')) {
                            folderPath = folderPath.substring(1);
                        }
                        if (fs.existsSync(folderPath)) {
                            const name = path.basename(folderPath);
                            projects.push({
                                name,
                                path: folderPath,
                                timestamp: now - projects.length * 1000, // Approximate timestamps
                            });
                        }
                    } catch { /* skip invalid entries */ }
                }
            }
        }

        // Also try storage.json as fallback
        if (projects.length === 0 && appData) {
            const storagePath = path.join(appData, 'Code', 'User', 'globalStorage', 'storage.json');
            if (fs.existsSync(storagePath)) {
                const raw = fs.readFileSync(storagePath, 'utf-8');
                const data = JSON.parse(raw);
                
                // Check for windowsState
                if (data.windowsState?.lastActiveWindow?.folder) {
                    const folderUri = data.windowsState.lastActiveWindow.folder;
                    let folderPath = folderUri.replace(/^file:\/\//i, '');
                    if (process.platform === 'win32' && folderPath.startsWith('/')) {
                        folderPath = folderPath.substring(1);
                    }
                    folderPath = decodeURIComponent(folderPath);
                    if (fs.existsSync(folderPath)) {
                        projects.push({
                            name: path.basename(folderPath),
                            path: folderPath,
                            timestamp: now,
                        });
                    }
                }
            }
        }
    } catch (error) {
        console.error('Failed to import recent projects from VS Code storage:', error);
    }

    // Deduplicate
    const seen = new Set<string>();
    return projects.filter(p => {
        if (seen.has(p.path)) return false;
        seen.add(p.path);
        return true;
    });
}

/**
 * Add a project to the recent projects list.
 * Called when a workspace folder is opened.
 */
export function addRecentProject(context: vscode.ExtensionContext, folderPath: string) {
    const projects = context.globalState.get<RecentProject[]>(RECENT_PROJECTS_KEY, []);
    const name = path.basename(folderPath);

    // Remove existing entry for this path (to avoid duplicates)
    const filtered = projects.filter(p => p.path !== folderPath);

    // Add to the front
    filtered.unshift({
        name,
        path: folderPath,
        timestamp: Date.now(),
    });

    // Trim to max
    const trimmed = filtered.slice(0, MAX_RECENT_PROJECTS);

    context.globalState.update(RECENT_PROJECTS_KEY, trimmed);
}

/**
 * Opens a project folder. If a workspace is already open, prompts the user
 * whether to open in current window or new window (JetBrains-style).
 */
export async function openProject(
    projectPath: string,
    openInNewWindow?: boolean
): Promise<void> {
    const uri = vscode.Uri.file(projectPath);

    if (openInNewWindow === undefined) {
        const projectName = path.basename(projectPath);
        const { showOpenDialog } = await import('./openDialog');
        const dialogResult = await showOpenDialog(projectName);

        if (!dialogResult) {
            return;
        }

        openInNewWindow = dialogResult.openInNewWindow;
    }

    await vscode.commands.executeCommand('vscode.openFolder', uri, openInNewWindow);
}

/**
 * Shows the QuickPick with recent projects and handles the selection.
 */
export async function showProjectSwitcher(context: vscode.ExtensionContext): Promise<void> {
    const config = vscode.workspace.getConfiguration('projectSelector');
    const maxProjects = config.get<number>('maxRecentProjects', 20);

    const projects = getRecentProjects(context, maxProjects);

    if (projects.length === 0) {
        vscode.window.showInformationMessage(
            'No recent projects found. Open some folders first!'
        );
        return;
    }

    // Create QuickPick items
    const items = projects.map((p) => ({
        label: `$(folder) ${p.name}`,
        description: p.path,
        detail: new Date(p.timestamp).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }),
        project: p,
    }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select a project to open...',
        matchOnDescription: true,
        matchOnDetail: true,
        ignoreFocusOut: true,
    });

    if (!selected) {
        return;
    }

    await openProject(selected.project.path);
}
