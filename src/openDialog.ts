import * as vscode from 'vscode';

/**
 * Result of the "Open in Current vs New Window" dialog.
 */
export interface OpenDialogResult {
    /** Whether to open in a new window */
    openInNewWindow: boolean;
    /** Whether the user wants to remember their choice */
    remember: boolean;
}

/**
 * Shows a JetBrains-style dialog asking the user whether to open the project
 * in the current window or a new window.
 *
 * This mimics the familiar JetBrains "Do you want to open the Project
 * in this Window or in a new Window?" dialog with a "Remember my choice" option.
 */
export async function showOpenDialog(
    projectName: string
): Promise<OpenDialogResult | undefined> {
    const config = vscode.workspace.getConfiguration('projectSelector');
    const defaultBehavior = config.get<string>('defaultBehavior', 'ask');
    const rememberChoice = config.get<boolean>('rememberChoice', false);

    // If "remember choice" is enabled, use the saved behavior directly
    if (rememberChoice && defaultBehavior !== 'ask') {
        return {
            openInNewWindow: defaultBehavior === 'newWindow',
            remember: true,
        };
    }

    // Build the dialog message
    const message = `Do you want to open "${projectName}" in this Window or in a new Window?`;

    // Options
    const currentWindowOption = 'Open in Current Window';
    const newWindowOption = 'Open in New Window';

    // Create a QuickPick for the JetBrains-style experience
    const quickPick = vscode.window.createQuickPick<vscode.QuickPickItem & { openInNewWindow: boolean }>();
    quickPick.title = 'Project Selector';
    quickPick.placeholder = message;
    quickPick.matchOnDescription = true;
    quickPick.matchOnDetail = true;
    quickPick.ignoreFocusOut = true;

    const items: (vscode.QuickPickItem & { openInNewWindow: boolean })[] = [
        {
            label: `$(window) ${currentWindowOption}`,
            description: 'Replace the current editor window with the selected project',
            openInNewWindow: false,
        },
        {
            label: `$(multiple-windows) ${newWindowOption}`,
            description: 'Open the project in a separate window',
            openInNewWindow: true,
        },
    ];

    quickPick.items = items;

    // "Remember my choice" checkbox simulation via a button
    let rememberChecked = false;

    // Show the QuickPick and return a promise
    const result = await new Promise<OpenDialogResult | undefined>((resolve) => {
        quickPick.onDidAccept(() => {
            const selected = quickPick.selectedItems[0];
            if (selected) {
                resolve({
                    openInNewWindow: selected.openInNewWindow,
                    remember: rememberChecked,
                });
            } else {
                resolve(undefined);
            }
            quickPick.dispose();
        });

        quickPick.onDidHide(() => {
            resolve(undefined);
            quickPick.dispose();
        });

        // Add additional buttons for "Remember my choice"
        quickPick.buttons = [
            {
                iconPath: new vscode.ThemeIcon(rememberChecked ? 'check' : 'circle-outline'),
                tooltip: 'Remember my choice',
            },
        ];

        quickPick.onDidTriggerButton(async (_button) => {
            rememberChecked = !rememberChecked;
            quickPick.buttons = [
                {
                    iconPath: new vscode.ThemeIcon(rememberChecked ? 'check' : 'circle-outline'),
                    tooltip: 'Remember my choice',
                },
            ];
        });

        quickPick.show();
    });

    // If user chose "remember", save the setting
    if (result && result.remember) {
        await config.update(
            'rememberChoice',
            true,
            vscode.ConfigurationTarget.Global
        );
        await config.update(
            'defaultBehavior',
            result.openInNewWindow ? 'newWindow' : 'currentWindow',
            vscode.ConfigurationTarget.Global
        );
    }

    return result;
}
