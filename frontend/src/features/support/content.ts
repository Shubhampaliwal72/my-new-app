// Demo placeholders are deliberately non-routable and never receive reports.
// Replace these fields and set demo=false only when real support details are ready.
export const supportContact={demo:true,email:'support@lymora.example',website:'https://lymora.example/support'};

export const helpArticles=[
 {title:'How do I find another device?',text:'Connect both computers to the same local network, open Lymora on each, and choose Find devices. Allow Lymora through Windows Firewall on your private network. Guest Wi-Fi or network isolation can prevent devices from reaching one another.'},
 {title:'What do the message ticks mean?',text:'A clock means delivery is pending. One tick means sent and awaiting confirmation. Two muted ticks mean delivered to the other backend; orange ticks mean a read receipt was received. Group messages show delivery separately for each member.'},
 {title:'How do I add a new line?',text:'Enter sends your message. Shift+Enter inserts a new line. Ctrl+Enter also sends, and Ctrl+Shift+Enter also inserts a new line.'},
 {title:'How do I share files and folders?',text:'Choose the plus button or drop files into a conversation. Review your selection and choose Send. Folders are sent as ZIP attachments. Receiving or previewing a file does not make it safe; open only files you trust.'},
 {title:'Where are my received files?',text:'Attachments are stored locally. Choose the download button to save a copy to your chosen location. You can change the suggested download folder in Settings, then Preferences.'},
 {title:'Why is a scheduled message waiting?',text:'Lymora and its background service must be running. A pending schedule waits for the receiving device to be reachable. Group schedules wait until the other current members are reachable. Closing Lymora completely pauses scheduling.'},
 {title:'What does Edit for me change?',text:'It changes how your delivered text message looks on this computer. The original sent text is preserved; other people keep seeing it. Use original text in the editor to restore your local view. Delete for me removes a local bubble, not another person\'s copy.'},
 {title:'Why did I not receive a desktop notification?',text:'Check Settings, then Preferences, and the Windows notification settings for Lymora. Notifications can be suppressed while your Lymora window is focused or by Windows Do not disturb. Keep Lymora running in the tray to receive background alerts.'},
 {title:'Does Lymora need the internet or an account?',text:'Local messaging and file sharing work without an internet connection or a cloud account. Message history and settings are stored on your computer.'},
 {title:'How do encrypted connections work?',text:'Choose Connect in a conversation. The other person accepts once, then you can chat and share files over an encrypted local connection. Saved device keys are checked automatically next time. Accept only requests you expect. For extra protection against first-connection impersonation, compare the optional fingerprints on both screens. Local history is not encrypted on disk.'},
];
