const mail = (subject) => `mailto:support.crysta@gmail.com?subject=${encodeURIComponent(subject)}`;

const questions = [
  ['How do I back up my data?', 'Open More and choose Save backup. The file goes to your downloads, and you can share it from the message that appears.'],
  ['How do I move to a new phone?', 'Send the backup file to the new phone, then open More, choose Restore backup and pick the file. It replaces the data on that phone.'],
  ['I removed a habit by mistake.', 'Open Trash and choose Restore. Habits you move to Trash stay there for 30 days.'],
  ['Why am I not getting alerts?', 'Alerts work only in the Android app. Allow notifications for Crysta in your phone settings.'],
];

export default function HelpPage({ onOpenPrivacy }) {
  return (
    <div className="content-panel privacy-page">
      <div className="section-header">
        <div>
          <h2>Help &amp; support</h2>
          <p>Quick answers, or write to us.</p>
        </div>
      </div>

      {questions.map(([question, answer]) => (
        <details key={question} className="help-item">
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}

      <div className="help-actions">
        <a className="goal-button" href={mail('Crysta help')}>Contact support</a>
        <a className="goal-toggle" href={mail('Crysta feedback')}>Send feedback</a>
        <button type="button" className="goal-toggle" onClick={onOpenPrivacy}>Read the privacy page</button>
      </div>
    </div>
  );
}
