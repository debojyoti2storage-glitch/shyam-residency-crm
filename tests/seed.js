// Made-up records for the automatic tests only. Not part of the website.
// Dates are relative to the day passed in.

export function seed(todayISO) {
  const day = (offset) => {
    const d = new Date(todayISO + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const at = (offset) => day(offset) + 'T05:30:00.000Z';
  const pad = (n, w) => String(n).padStart(w, '0');
  const leadId = (n) => 'SRP-' + pad(n, 3);

  const A = 'admin@example.com';
  const S1 = 'staff1@example.com';
  const S2 = 'staff2@example.com';

  const Staff = [
    { email: A, name: 'Neha Rao', role: 'admin', mobile: '9000000091', active: true },
    { email: S1, name: 'Arjun Mehta', role: 'staff', mobile: '9000000092', active: true },
    { email: S2, name: 'Priya Nair', role: 'staff', mobile: '9000000093', active: true }
  ];

  // [name, assignedTo, status, source, requirement, budget, location, interest, age in days, remark, nextAction, deadReason]
  const leadRows = [
    ['Rohan Verma', S1, 'New', 'Website', '2 BHK', '55 lakh', 'North side', '', 0, 'Asked for a price list.', 'Call back'],
    ['Sunita Joshi', S2, 'New', 'Walk-in', '3 BHK', '80 lakh', 'Station road', '', 0, 'Prefers a higher floor.', 'Call back'],
    ['No name', '', 'New', '', '', '', '', '', 1, '', ''],
    ['No name', '', 'New', '', '', '', '', '', 1, '', ''],
    ['No name', S2, 'Called', '', '', '', '', '', 2, '', ''],
    ['Deepa Kulkarni', S1, 'WIP', 'Property portal', '2 BHK', '58 lakh', 'North side', 'Medium', 6, 'Comparing two projects.', 'Share floor plan'],
    ['Vikram Sethi', S1, 'WIP', 'Google Ads', '3 BHK', '90 lakh', 'Ring road', 'High', 9, 'Loan pre-approval in progress.', 'Confirm visit day'],
    ['Anita Fernandes', S2, 'WIP', 'Website', '2 BHK', '52 lakh', 'West end', 'Medium', 12, '', 'Send brochure'],
    ['Suresh Iyer', S2, 'Wait list', 'Newspaper', '1 BHK', '35 lakh', 'Old town', 'Low', 15, 'Buying next year.', 'Check after a month'],
    ['Farah Khan', A, 'WIP', 'Channel partner', '4 BHK', '1.4 crore', 'Lake view', 'Medium', 8, '', 'Share payment plan'],
    ['Nitin Bose', S1, 'WIP', 'Instagram', '2 BHK', '50 lakh', 'Station road', 'Medium', 20, 'Waiting for family to travel.', 'Call on the weekend'],
    ['Meera Chawla', S1, 'Site Visit Planned', 'Walk-in', '3 BHK', '85 lakh', 'Ring road', 'High', 5, 'Coming with parents.', 'Meet at site'],
    ['Gaurav Tiwari', S2, 'Site Visit Planned', 'Facebook', '2 BHK', '57 lakh', 'North side', 'Medium', 4, '', 'Meet at site'],
    ['Lata Menon', S2, 'Site Visit Planned', 'Reference', '2 BHK', '62 lakh', 'West end', 'Medium', 10, 'Wants an east facing flat.', 'Arrange pickup'],
    ['Harish Gupta', A, 'Site Visit Planned', 'Website', 'Office', '70 lakh', 'Market area', '', 7, '', 'Meet at site'],
    ['Pooja Saxena', S1, 'Site Visit Done', 'Property portal', '2 BHK', '59 lakh', 'North side', 'High', 18, 'Liked the sample flat.', 'Discuss rate'],
    ['Ajay Chauhan', S1, 'Site Visit Done', 'Hoarding', '3 BHK', '78 lakh', 'Station road', 'Medium', 25, 'Budget is tight.', 'Offer smaller 3 BHK'],
    ['Ritu Malhotra', S2, 'Site Visit Done', 'Google Ads', '2 BHK', '54 lakh', 'Old town', 'Medium', 22, '', 'Second visit'],
    ['Sameer Dutta', A, 'Site Visit Done', 'Walk-in', '4 BHK', '1.3 crore', 'Lake view', 'High', 14, 'Asked about parking.', 'Confirm parking'],
    ['Neeraj Bhatt', S1, 'Booked', 'Reference', '2 BHK', '61 lakh', 'North side', 'High', 40, '', 'Collect documents'],
    ['Shalini Ghosh', S2, 'Booked', 'Walk-in', '3 BHK', '88 lakh', 'Ring road', 'High', 55, '', 'Agreement copy'],
    ['Tarun Kapoor', A, 'Booked', 'Website', '2 BHK', '56 lakh', 'West end', 'High', 30, '', 'Follow loan'],
    ['Divya Reddy', S1, 'Dead', 'Newspaper', '1 BHK', '25 lakh', 'Market area', 'Low', 45, '', '', 'Budget mismatch'],
    ['Prakash Jain', S2, 'Dead', 'Instagram', '3 BHK', '75 lakh', 'Old town', 'Low', 50, '', '', 'Bought elsewhere']
  ];

  const Leads = leadRows.map((r, i) => {
    const [name, assignedTo, status, source, requirement, budget, location, interest, age, remark, nextAction, deadReason] = r;
    return {
      id: leadId(i + 1), date: day(-age), source, location, name,
      mobile: '90000000' + pad(i + 1, 2),
      email: i % 3 === 0 && name !== 'No name' ? name.toLowerCase().replace(/ /g, '.') + '@example.com' : '',
      requirement, budget, assignedTo, status, deadReason: deadReason || '', remark, interest, nextAction,
      createdAt: at(-age), updatedAt: at(-Math.min(age, 1)),
      missedCalls: i === 3 ? '2' : '', lastMissed: i === 3 ? 'Busy' : '', lastMissedAt: i === 3 ? at(-1) : ''
    };
  });
  const owner = (n) => Leads[n - 1].assignedTo;

  // [lead, offset, type, attendees, flat, feedback, objection, interest]
  const Visits = [
    [12, 1, '1st Visit', 'Customer and parents', '', '', '', ''],
    [13, 0, '1st Visit', 'Customer and spouse', '', '', '', ''],
    [14, 3, '1st Visit', 'Customer', '', '', '', ''],
    [15, 6, '1st Visit', 'Customer and partner', '', '', '', ''],
    [16, -6, '1st Visit', 'Couple', 'A-302', 'Liked the layout and light.', 'Rate slightly high', 'High'],
    [17, -10, '1st Visit', 'Customer', 'B-504', 'Wants a bigger kitchen.', 'Budget', 'Medium'],
    [18, -8, '1st Visit', 'Family of four', 'A-201', 'Asked about the school distance.', '', 'Medium'],
    [19, -12, '1st Visit', 'Customer', 'C-901', 'Liked the view.', 'Parking', 'Medium'],
    [19, -2, '2nd Visit', 'Customer and spouse', 'C-901', 'Ready to discuss terms.', '', 'High'],
    [20, -15, '1st Visit', 'Couple', 'A-404', 'Decided on the fourth floor.', '', 'High'],
    [21, -30, '3rd Visit', 'Family', 'B-702', 'Confirmed.', '', 'High'],
    [22, -9, '1st Visit', 'Customer', 'A-105', 'Good to go.', '', 'High']
  ].map(([n, offset, visitType, attendees, flatShown, feedback, objection, interest], i) => ({
    id: 'V-' + pad(i + 1, 4), leadId: leadId(n), date: day(offset), visitType, attendees, flatShown,
    feedback, objection, interest, createdBy: owner(n),
    createdAt: at(Math.min(offset, 0)), updatedAt: at(Math.min(offset, 0))
  }));

  // [lead, due offset, remark, done, outcome]
  const FollowUps = [
    [6, -3, 'Send the floor plan and confirm receipt.', false, ''],
    [8, -1, 'Ask whether the brochure arrived.', false, ''],
    [17, -2, 'Discuss the smaller 3 BHK.', false, ''],
    [10, -4, 'Payment plan questions.', false, ''],
    [1, 0, 'First call with price list.', false, ''],
    [7, 0, 'Confirm the visit day.', false, ''],
    [13, 0, 'Remind about the visit.', false, ''],
    [16, 0, 'Discuss the rate.', false, ''],
    [2, 1, 'Call about higher floors.', false, ''],
    [12, 1, 'Meet at the site gate.', false, ''],
    [11, 3, 'Family returns this week.', false, ''],
    [20, 4, 'Collect identity documents.', false, ''],
    [18, 5, 'Plan the second visit.', false, ''],
    [9, 30, 'Check again next month.', false, ''],
    [16, -8, 'Invite to the site.', true, 'Visit agreed.'],
    [19, -5, 'Ask about a second visit.', true, 'Came with spouse.']
  ].map(([n, offset, remark, done, outcome], i) => ({
    id: 'F-' + pad(i + 1, 4), leadId: leadId(n), dueDate: day(offset), remark, done, outcome,
    doneAt: done ? at(offset) : '', createdBy: owner(n),
    createdAt: at(Math.min(offset, 0) - 2), updatedAt: at(Math.min(offset, 0))
  }));

  // [lead, flat, type, rate, token, offset, status, notes]
  const Bookings = [
    [20, 'A-404', '2 BHK', '5200', '200000', -12, 'Token received', 'Loan through the customer\'s own bank.'],
    [21, 'B-702', '3 BHK', '5400', '300000', -25, 'Agreement done', ''],
    [22, 'A-105', '2 BHK', '5100', '150000', -5, 'Token received', '']
  ].map(([n, flatNo, flatType, ratePerSqft, tokenAmount, offset, status, notes], i) => ({
    id: 'B-' + pad(i + 1, 4), leadId: leadId(n), flatNo, flatType, ratePerSqft, tokenAmount,
    tokenDate: day(offset), status, notes, createdBy: owner(n), createdAt: at(offset), updatedAt: at(offset)
  }));

  const Activity = Leads.map((l, i) => ({
    id: 'A-' + pad(i + 1, 4), at: l.createdAt, by: l.assignedTo || 'CRM sheet', leadId: l.id,
    type: 'lead.create', detail: 'Created lead'
  }));

  const Templates = [
    ['First hello', 'Hello {name}, this is {staff} from {project}. Thank you for your enquiry. When would be a good time to talk?'],
    ['Visit reminder', 'Hello {name}, a reminder of your site visit to {project} on {visitDate}. See you there. - {staff}'],
    ['After visit', 'Hello {name}, thank you for visiting {project}. Do you have any questions about the {requirement} options? - {staff}'],
    ['Follow-up', 'Hello {name}, {staff} from {project} here. Just checking whether you had a chance to think it over. Happy to help.'],
    ['Booking update', 'Hello {name}, an update on your booking of flat {flat} at {project}. - {staff}']
  ].map(([name, body], i) => ({ id: 'T-' + pad(i + 1, 4), name, body, active: true }));

  const lists = {
    sources: ['Walk-in', 'Reference', 'Website', 'Facebook', 'Instagram', 'Google Ads', 'Hoarding',
      'Newspaper', 'Property portal', 'Channel partner', 'Other'],
    requirements: ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Shop', 'Office', 'Other'],
    statuses: ['New', 'Called', 'WIP', 'Site Visit Planned', 'Site Visit Done', 'Booked', 'Wait list', 'Dead'],
    deadReasons: ['Budget mismatch', 'Bought elsewhere', 'Location not suitable',
      'Requirement not available', 'Not responding', 'Plan postponed', 'Wrong number', 'Other'],
    visitTypes: ['1st Visit', '2nd Visit', '3rd Visit', 'Further visit'],
    interestLevels: ['High', 'Medium', 'Low']
  };
  const Settings = Object.entries(lists).map(([key, values]) => ({ key, value: JSON.stringify(values) }));

  return { Leads, Visits, FollowUps, Bookings, Activity, Staff, Logins: [], Templates, Settings };
}
