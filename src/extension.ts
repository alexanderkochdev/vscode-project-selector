import * as vscode from 'vscode';
import * as path from 'path';
import { showProjectSwitcher, addRecentProject } from './projectSwitcher';

/**
 * The status bar item that shows the current project name prominently.
 * This is the closest we can get to a "second header" in VS Code's API.
 */
let statusBarItem: vscode.StatusBarItem | undefined;

/**
 * This method is called when the extension is activated.
 */
export function activate(context: vscode.ExtensionContext) {
    console.log('Project Selector extension is now active!');

    // Register the "Switch Project" command
    const switchCommand = vscode.commands.registerCommand(
        'projectSelector.switchProject',
        async () => {
            await showProjectSwitcher(context);
        }
    );
    context.subscriptions.push(switchCommand);

    // Create the prominent status bar item
    createStatusBarItem(context);

    // Track recently opened folders
    trackRecentProjects(context);

    // Listen for workspace folder changes
    context.subscriptions.push(
        vscode.workspace.onDidChangeWorkspaceFolders(() => {
            updateStatusBarItem();
            trackRecentProjects(context);
        })
    );

    // Listen for configuration changes
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('projectSelector.showHeaderBar')) {
                const config = vscode.workspace.getConfiguration('projectSelector');
                const show = config.get<boolean>('showHeaderBar', true);
                if (show) {
                    createStatusBarItem(context);
                } else {
                    disposeStatusBarItem();
                }
            }
            if (e.affectsConfiguration('projectSelector')) {
                updateStatusBarItem();
            }
        })
    );

    // Listen for window focus changes
    context.subscriptions.push(
        vscode.window.onDidChangeWindowState(() => {
            updateStatusBarItem();
        })
    );

    // Initial update
    updateStatusBarItem();
}

/**
 * Track the currently opened folder as a recent project.
 */
function trackRecentProjects(context: vscode.ExtensionContext) {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (workspaceFolders && workspaceFolders.length > 0) {
        for (const folder of workspaceFolders) {
            addRecentProject(context, folder.uri.fsPath);
        }
    }
}

/**
 * Creates the status bar item.
 * Uses maximum priority and prominent styling to act as a "header" for project info.
 */
function createStatusBarItem(context: vscode.ExtensionContext) {
    const config = vscode.workspace.getConfiguration('projectSelector');
    const show = config.get<boolean>('showHeaderBar', true);

    if (!show) {
        disposeStatusBarItem();
        return;
    }

    if (statusBarItem) {
        updateStatusBarItem();
        return;
    }

    statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        Number.MAX_SAFE_INTEGER
    );

    statusBarItem.command = 'projectSelector.switchProject';
    statusBarItem.tooltip = 'Switch Project (click to open project selector)';
    statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.prominentForeground');

    context.subscriptions.push(statusBarItem);

    updateStatusBarItem();
    statusBarItem.show();
}

/**
 * Updates the status bar item text and tooltip.
 */
function updateStatusBarItem() {
    if (!statusBarItem) return;

    const workspaceFolders = vscode.workspace.workspaceFolders;

    if (workspaceFolders && workspaceFolders.length > 0) {
        const folderName = path.basename(workspaceFolders[0].uri.fsPath);
        const fullPath = workspaceFolders[0].uri.fsPath;

        statusBarItem.text = `$(project) ${folderName}  $(chevron-down)`;
        statusBarItem.tooltip =
            `Project: ${folderName}\n` +
            `Path: ${fullPath}\n` +
        `---\n` +
            `Click to switch project\n` +
            `Tip: Use Ctrl+Alt+P to switch quickly`;
    } else {
        statusBarItem.text = `$(project) No Project Open  $(chevron-down)`;
        statusBarItem.tooltip = 'Click to open a recent project';
    }
}

/**
 * Disposes the status bar item.
 */
function disposeStatusBarItem() {
    if (statusBarItem) {
        statusBarItem.dispose();
        statusBarItem = undefined;
    }
}

/**
 * This method is called when the extension is deactivated.
 */
export function deactivate() {
    disposeStatusBarItem();
}
