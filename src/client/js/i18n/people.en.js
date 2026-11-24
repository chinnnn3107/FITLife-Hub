/**
 * English texts of the people screens (S3-15), following the UI/UX Prototype.
 * Same keys as people.vi.js. Use t('people.<...>').
 */
export default {
  // Tab "Staff" (accountsPanel)
  staff: {
    pageTitle: 'Staff · FITLife Management',
    eyebrow: 'Management / Admin · All branches',
    title: 'Staff',
    intro:
      'Shared screen for the Branch Manager and Admin; data and actions are limited by role scope (the Admin inherits every Manager use case).',
    kpis: 'Employee counts',
    kpiWorking: 'Employees working',
    kpiWorkingMeta: 'All branches',
    kpiPt: 'Personal Trainer',
    kpiReceptionist: 'Receptionist',
    kpiLeft: 'Left the company',
    kpiLeftMeta: 'History kept, account locked',
    profilesTitle: 'Employee profiles & branch assignments',
    profilesSub:
      'Only the Admin creates, edits, transfers, locks and terminates employee accounts; each branch has at most one Branch Manager.',
    add: '+ Add employee',
    searchLabel: 'Search by name, email, phone or ID',
    searchPlaceholder: 'Search accounts…',
    empty: 'No matching account.',
    historyTitle: 'Branch assignment history',
    historySub: 'Each employee has at most one active assignment at a time',
    active: 'Active',
    allBranches: 'All branches',
    notAssigned: 'Not assigned',
    since: 'since {date}',
    working: 'Working',
    left: 'Left',
    leftSince: 'Left on {date}',
    accountActive: 'Active',
    accountLocked: 'Locked',
    historyOnly: 'History only',
    confirm: 'Confirm',
    cols: {
      account: 'Account',
      role: 'Role',
      branch: 'Branch',
      workStatus: 'Employment status',
      actions: 'Actions',
      employee: 'Employee',
      start: 'Start',
      end: 'End',
    },
    actions: {
      edit: 'Edit',
      transfer: 'Transfer',
      lock: 'Lock',
      unlock: 'Unlock',
      terminate: 'Terminate',
    },
    fields: {
      fullName: 'Full name',
      email: 'Email (login name)',
      phoneNumber: 'Phone number',
      role: 'Role',
      hireDate: 'Hire date',
      branch: 'Branch assigned from the hire date',
      baseSalary: 'Base salary / month (VND)',
      sessionCommission: 'Commission per PT session (VND, PT only)',
      newBranch: 'New branch',
      startDate: 'Start date of the new assignment',
      terminationDate: 'Termination date (the first day the employee no longer works)',
    },
    addTitle: 'Add employee',
    addNote:
      'The system creates the account (the email is the login name, the initial password is stored only as a hash), a "working" employee profile and a branch assignment starting on the hire date. Instructors have no work schedule: they work when group sessions are assigned to them.',
    addConfirm: 'Create employee',
    added: 'Employee account created.',
    editTitle: 'Update employee profile',
    editNote: 'A role change also changes the role of the account in the same transaction. When changing to PT, enter the commission per session.',
    editConfirm: 'Save profile',
    edited: 'Employee profile updated.',
    transferTitle: 'Transfer to another branch',
    // "\n" starts a new line in the dialog.
    transferNote:
      '{name} · {role}\n' +
      'Current: {current}\n\n' +
      'The current assignment ends before the new start date; work schedules at the old branch from that day are cancelled (booked PT sessions are cancelled by the system and returned). The assignment history is kept.',
    transferConfirm: 'Save assignment',
    transferred: 'New assignment saved. {schedules} work schedules and {appointments} PT sessions at the old branch were handled.',
    terminateTitle: 'Terminate employment · {name}',
    terminateNote:
      '{role}. The status changes from Working to Left.\n\n' +
      '• Active branch assignment: {assignment}\n' +
      '• Upcoming scheduled work schedules: {schedules}\n' +
      '• Upcoming booked PT sessions: {appointments}\n\n' +
      'The account is locked and its sessions are revoked; the system ends the assignment, cancels the booked sessions from the termination date (sessions returned) and cancels the work schedules. All history is kept.',
    terminateConfirm: 'Confirm termination',
    terminated: 'Employment of {name} terminated. The account is locked.',
    lockTitle: 'Lock employee account',
    lockNote: 'Active → locked; open login sessions are revoked.',
    unlockTitle: 'Unlock account',
    unlockNote: 'Locked → Active.',
    accountSaved: 'Account status updated.',
  },
};
