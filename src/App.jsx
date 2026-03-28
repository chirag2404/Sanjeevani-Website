import { useState, useEffect } from 'react';
import { ref, onValue, push, set, update, remove } from 'firebase/database';
import { db, auth } from './firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import './index.css';

const avatarColors = [
  { bg: '#E6F1FB', color: '#185FA5' }, { bg: '#E1F5EE', color: '#0F6E56' }, { bg: '#FAEEDA', color: '#854F0B' },
  { bg: '#FBEAF0', color: '#993556' }, { bg: '#EEEDFE', color: '#534AB7' }, { bg: '#FAECE7', color: '#993C1D' }
];

function App() {
  const [activePage, setActivePage] = useState('home');
  const [activeDepartment, setActiveDepartment] = useState('General Ward');
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const [patients, setPatients] = useState([]);

  useEffect(() => {
    const patientsRef = ref(db, 'patients');
    const unsubscribe = onValue(patientsRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const patientsData = Object.keys(data).map(key => ({ id: key, notes: [], dosages: [], history: [], department: data[key].department || 'General Ward', ...data[key] }));
        setPatients(patientsData);
      } else {
        setPatients([]);
      }
    });
    return () => unsubscribe();
  }, []);
  const [selectedId, setSelectedId] = useState(null);
  const [currentTab, setCurrentTab] = useState('overview');

  const [isAddPatientModalOpen, setAddPatientModalOpen] = useState(false);
  const [isAddDosageModalOpen, setAddDosageModalOpen] = useState(false);
  const [editPatientId, setEditPatientId] = useState(null);
  const [isEmergency, setIsEmergency] = useState(false);

  const [toast, setToast] = useState({ message: '', visible: false });
  let toastTimeout = null;

  const showToast = (message) => {
    setToast({ message, visible: true });
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => setToast({ message: '', visible: false }), 2500);
  };

  const departmentPatients = patients.filter(p => p.department === activeDepartment);
  const selectedPatient = departmentPatients.find(p => p.id === selectedId);

  // Bypassed Login checks for now
  
  return (
    <div className={`hospital-site ${isEmergency ? 'emergency-mode' : ''}`}>
      <HospitalHeader showSignOut={false} activePage={activePage} onNavigate={setActivePage} isEmergency={isEmergency} toggleEmergency={() => setIsEmergency(!isEmergency)} />
      
      {activePage === 'home' && <HomePage onNavigate={setActivePage} />}
      {activePage === 'departments' && <DepartmentsPage onSelectDepartment={(dept) => { setActiveDepartment(dept); setActivePage('staff'); setSelectedId(null); }} />}
      {activePage === 'patient-portal' && <PatientPortalPage patients={patients} />}
      {activePage === 'staff' && (
        <main className="site-content-wrapper">
          <div className="dash">
      <Sidebar
        patients={departmentPatients}
        selectedId={selectedId}
        activeDepartment={activeDepartment}
        isEmergency={isEmergency}
        onSelect={setSelectedId}
        onAddPatient={() => { setEditPatientId(null); setAddPatientModalOpen(true); }}
        onSwitchWard={setActiveDepartment}
      />
      <div className="main">
        <Topbar
          patient={selectedPatient}
          currentTab={currentTab}
          onTabChange={setCurrentTab}
        />
        <div className="content">
          <DashboardStats patients={departmentPatients} />

          {currentTab === 'overview' && (
            <OverviewTab
              patient={selectedPatient}
              isEmergency={isEmergency}
              onEdit={() => { setEditPatientId(selectedPatient.id); setAddPatientModalOpen(true); }}
              onDischarge={async (id) => {
                await remove(ref(db, `patients/${id}`));
                setSelectedId(null);
                showToast(selectedPatient.name + ' discharged and removed');
              }}
            />
          )}

          {currentTab === 'dosage' && (
            <DosageTab
              patient={selectedPatient}
              onAddDosage={() => setAddDosageModalOpen(true)}
              onRemoveDosage={async (idx) => {
                const updatedDosages = selectedPatient.dosages.filter((_, i) => i !== idx);
                await update(ref(db, `patients/${selectedPatient.id}`), { dosages: updatedDosages });
                showToast('Medication removed');
              }}
            />
          )}

          {currentTab === 'history' && (
            <HistoryTab
              patient={selectedPatient}
              onLogAdmin={(medName, action) => {
                const newLog = { medName, action, time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) };
                const updatedHistory = [...selectedPatient.history, newLog];
                update(ref(db, `patients/${selectedPatient.id}`), { history: updatedHistory });
                showToast(`Marked as ${action}`);
              }}
            />
          )}

          {currentTab === 'notes' && (
            <NotesTab
              patient={selectedPatient}
              onAddNote={async (text) => {
                const newNote = { text, time: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) };
                const updatedNotes = [...selectedPatient.notes, newNote];
                await update(ref(db, `patients/${selectedPatient.id}`), { notes: updatedNotes });
                showToast('Note saved');
              }}
            />
          )}

          {currentTab === 'dispenser' && (
            <DispenserTab patient={selectedPatient} />
          )}
        </div>
      </div>

      <AddPatientModal
        isOpen={isAddPatientModalOpen}
        onClose={() => setAddPatientModalOpen(false)}
        activeDepartment={activeDepartment}
        patient={editPatientId ? patients.find(p => p.id === editPatientId) : null}
        onSave={async (data) => {
          try {
            if (editPatientId) {
              await update(ref(db, `patients/${editPatientId}`), data);
              showToast('Patient updated');
            } else {
              const newPatientData = { notes: [], dosages: [], history: [], ...data };
              const newRef = push(ref(db, 'patients'));
              await set(newRef, newPatientData);
              setSelectedId(newRef.key);
              showToast('Patient admitted successfully');
            }
          } catch (e) { console.error(e); showToast('Error saving patient'); }
          setAddPatientModalOpen(false);
        }}
      />

      <AddDosageModal
        isOpen={isAddDosageModalOpen}
        onClose={() => setAddDosageModalOpen(false)}
        onSave={async (data) => {
          const updatedDosages = [...selectedPatient.dosages, data];
          await update(ref(db, `patients/${selectedPatient.id}`), { dosages: updatedDosages });
          setAddDosageModalOpen(false);
          showToast('Medication added');
        }}
      />

      <div className={`toast ${toast.visible ? 'show' : ''}`}>{toast.message}</div>
        </div>
        </main>
      )}
      <HospitalFooter />
    </div>
  );
}

// Subcomponents

function getInitials(name) { return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase(); }

function StatusBadge({ status }) {
  const map = { stable: 'badge-stable', critical: 'badge-critical', obs: 'badge-obs', discharge: 'badge-discharge' };
  const label = { stable: 'Stable', critical: 'Critical', obs: 'Under observation', discharge: 'Ready for discharge' };
  return <span className={`badge ${map[status] || 'badge-stable'}`}>{label[status] || status}</span>;
}

function Sidebar({ patients, selectedId, onSelect, onAddPatient, activeDepartment, onSwitchWard, isEmergency }) {
  return (
    <div className="sidebar">
      <div className="logo">
        <div className="logo-icon" style={{ background: 'transparent', width: 'auto', height: 'auto', border: 'none' }}>
          <svg width="32" height="32" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
             <path d="M50 95 C 10 90, 10 35, 45 10 C 25 35, 25 70, 50 95 Z" fill="#10b981"/>
             <path d="M55 12 C 85 15, 95 40, 55 90 C 85 65, 80 25, 55 12 Z" fill="#064e3b"/>
             <path d="M 44 35 h 12 v 12 h 12 v 12 h -12 v 12 h -12 v -12 h -12 v -12 h 12 z" fill="#064e3b" />
          </svg>
        </div>
        <div>
          <div className="logo-text">Sanjeevani</div>
          <div className="logo-sub">Staff Module App</div>
        </div>
      </div>
      
      <div className="ward-switcher" style={{ padding: '0.5rem 1.25rem', marginBottom: '0.5rem' }}>
         <label style={{ fontSize: '11px', fontWeight: '700', color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Current Wing</label>
         <select
            value={activeDepartment}
            onChange={(e) => onSwitchWard(e.target.value)}
            style={{ width: '100%', padding: '0.65rem 0.5rem', marginTop: '0.4rem', borderRadius: '8px', border: '1px solid var(--color-border)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: '600', color: 'var(--color-text-main)', background: '#f8fafc', outline: 'none' }}
         >
             <option>General Ward</option><option>Cardiology</option><option>Neurology</option>
             <option>Intensive Care Unit (ICU)</option><option>Orthopedics</option><option>Pediatrics</option>
             <option>Physiotherapy</option><option>Smart Pharmacy</option>
         </select>
      </div>

      <div className="patient-list">
        {patients.length > 0 ? patients.map((p, i) => {
          const c = avatarColors[i % avatarColors.length];
          const dotColor = { stable: '#639922', critical: '#E24B4A', obs: '#EF9F27', discharge: '#1D9E75' }[p.status] || '#888';
          return (
            <div key={p.id} className={`patient-item ${p.id === selectedId ? 'active' : ''} ${isEmergency && p.id === selectedId ? 'emergency-flash' : ''}`} onClick={() => onSelect(p.id)}>
              <div className="p-avatar" style={{ background: c.bg, color: c.color }}>{getInitials(p.name)}</div>
              <div><div className="p-name">{p.name}</div><div className="p-bed">Bed {p.bed || '—'}</div></div>
              <div className="status-dot" style={{ background: dotColor }}></div>
            </div>
          );
        }) : <div style={{ fontSize: '12px', color: 'var(--color-text-tertiary)', padding: '8px 10px' }}>No patients admitted</div>}
      </div>
      <button className="add-btn" onClick={onAddPatient}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 4v16M4 12h16" strokeLinecap="round" /></svg>
        Admit new patient
      </button>
    </div>
  );
}

function Topbar({ patient, currentTab, onTabChange }) {
  return (
    <div className="topbar">
      <div>
        <div className="topbar-title">{patient ? patient.name : 'Select a patient'}</div>
        <div className="topbar-sub">
          {patient ? `Bed ${patient.bed || '—'} · ${patient.diag || 'No diagnosis'} · ${patient.age} yrs` : 'Choose from the list or admit a new patient'}
        </div>
      </div>
      <div className="tab-bar">
        {['overview', 'dosage', 'history', 'notes', 'dispenser'].map(tab => (
          <button key={tab} className={`tab ${currentTab === tab ? 'active' : ''}`} onClick={() => onTabChange(tab)}>
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
}

function DashboardStats({ patients }) {
  const critical = patients.filter(p => p.status === 'critical').length;
  const obs = patients.filter(p => p.status === 'obs').length;
  const meds = patients.reduce((a, p) => a + p.dosages.length, 0);
  return (
    <div className="stats-row">
      <div className="stat-card"><div className="stat-label">Total patients</div><div className="stat-val">{patients.length}</div><div className="stat-delta">Ward B</div></div>
      <div className="stat-card"><div className="stat-label">Critical</div><div className="stat-val">{critical}</div><div className="stat-delta">Needs attention</div></div>
      <div className="stat-card"><div className="stat-label">Under observation</div><div className="stat-val">{obs}</div><div className="stat-delta">Monitoring</div></div>
      <div className="stat-card"><div className="stat-label">Active medications</div><div className="stat-val">{meds}</div><div className="stat-delta">Across all patients</div></div>
    </div>
  );
}

function OverviewTab({ patient, onEdit, onDischarge, isEmergency }) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState(null);

  const generateSummary = () => {
    setAiLoading(true);
    setTimeout(() => {
      setAiSummary("Patient is stable. No risks detected. All vitals are securely tracked and automated medication is dispensing correctly. Continue current regimen.");
      setAiLoading(false);
    }, 1200);
  };

  if (!patient) return <div id="overviewTab"><div className="two-col"><div className="panel"><div className="panel-header"><span className="panel-title">Patient details</span></div><div className="panel-body"><div className="empty-state">No patient selected</div></div></div></div></div>;

  const rows = [
    ['Age', patient.age + ' years'], ['Gender', patient.gender || '—'], ['Blood group', patient.blood || '—'],
    ['Bed', patient.bed || '—'], ['Admitted', patient.date || '—'], ['Diagnosis', patient.diag || '—']
  ];

  return (
    <div id="overviewTab">
      {/* 1. AI Smart Insights Banner */}
      <div className={`ai-insights-banner glass-panel ${isEmergency ? 'emergency-flash' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem 1.5rem', marginBottom: '1.5rem', borderRadius: '12px', borderLeft: isEmergency ? '4px solid #ef4444' : '4px solid #10b981', background: isEmergency ? 'rgba(239, 68, 68, 0.05)' : 'rgba(16, 185, 129, 0.05)', transition: 'all 0.3s' }}>
        <div style={{ color: isEmergency ? '#ef4444' : '#10b981', fontSize: '24px', animation: 'pulse-glow 2s infinite' }}>{isEmergency ? '⚠️' : '✨'}</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: isEmergency ? '#b91c1c' : '#10b981', letterSpacing: '0.05em' }}>{isEmergency ? 'CRITICAL ALERT ACTIVE' : 'AI Real-time Analytics'}</div>
          <div style={{ fontSize: '15px', color: 'var(--color-text-main)', fontWeight: 500 }}>{isEmergency ? `Abnormal heart rate and severe arrhythmia detected at Bed ${patient.bed || 'N/A'}. Manual intervention required immediately.` : 'All vitals strictly stable. Next automated dose due in 15 minutes. No anomalies detected across historic logs.'}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
        {/* COL 1: Patient details + AI Summary Button */}
        <div className="panel glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="panel-header"><span className="panel-title">Patient details</span></div>
          <div className="panel-body" style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1rem' }}>
              <div className="p-avatar" style={{ width: '44px', height: '44px', fontSize: '14px', background: '#E6F1FB', color: '#185FA5' }}>{getInitials(patient.name)}</div>
              <div><div style={{ fontSize: '15px', fontWeight: 500 }}>{patient.name}</div><StatusBadge status={isEmergency ? 'critical' : patient.status} /></div>
            </div>
            <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
              <tbody>
                {rows.map(([k, v]) => (
                  <tr key={k}><td style={{ padding: '6px 0', color: 'var(--color-text-subtle)', width: '40%' }}>{k}</td><td style={{ padding: '6px 0', color: 'var(--color-text-main)', fontWeight: 500 }}>{v}</td></tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid var(--color-border)' }}>
                <button className={`btn-primary ${aiLoading ? 'loading' : ''}`} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }} onClick={generateSummary} disabled={aiLoading}>
                  {aiLoading ? 'Analyzing...' : 'Generate AI Summary'}
                </button>
                {aiSummary && (
                  <div style={{ marginTop: '1rem', padding: '1rem', background: '#f8fafc', borderRadius: '8px', fontSize: '13px', lineHeight: 1.5, color: 'var(--color-text-muted)', border: '1px solid var(--color-border)', animation: 'fade-in 0.3s' }}>
                    <strong>Insight: </strong>{aiSummary}
                  </div>
                )}
             </div>
          </div>
        </div>




      </div>
    </div>
  );
}

function DosageTab({ patient, onAddDosage, onRemoveDosage }) {
  return (
    <div id="dosageTab">
      <div className="panel glass-panel">
        <div className="panel-header">
          <span className="panel-title">Dosage management</span>
          <button className="btn-primary" style={{ fontSize: '12px', padding: '6px 12px' }} onClick={onAddDosage} disabled={!patient}>+ Add medication</button>
        </div>
        <div>
          {patient ? (
            patient.dosages.length ? (
              <table className="dosage-table">
                <thead><tr><th>Medication</th><th>Dosage</th><th>Frequency</th><th>Route</th><th>Duration</th><th>Start</th><th>Instructions</th><th>Dr.</th><th></th></tr></thead>
                <tbody>{patient.dosages.map((m, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 500 }}>{m.name}</td>
                    <td>{m.dose}</td><td>{m.freq}</td>
                    <td><span className="tag tag-blue">{m.route}</span></td>
                    <td>{m.dur}</td><td>{m.start || '—'}</td>
                    <td style={{ color: 'var(--color-text-secondary)' }}>{m.instr || '—'}</td>
                    <td style={{ color: 'var(--color-text-secondary)' }}>{m.doc || '—'}</td>
                    <td><button className="del-btn" onClick={() => onRemoveDosage(idx)}>×</button></td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <div className="empty-state">No medications. Click "+ Add medication" to prescribe.</div>
          ) : <div className="empty-state">Select a patient to manage dosages</div>}
        </div>
      </div>
    </div>
  );
}

function NotesTab({ patient, onAddNote }) {
  const [text, setText] = useState('');
  if (!patient) return <div id="notesTab"><div className="panel"><div className="panel-header"><span className="panel-title">Clinical notes</span></div><div className="panel-body"><div className="empty-state">Select a patient</div></div></div></div>;

  return (
    <div id="notesTab">
      <div className="panel">
        <div className="panel-header"><span className="panel-title">Clinical notes</span></div>
        <div className="panel-body">
          <div className="form-group">
            <label>Add note</label>
            <textarea rows="3" value={text} onChange={(e) => setText(e.target.value)} placeholder="Enter clinical note..."></textarea>
          </div>
          <div className="action-row">
            <button className="btn-primary" onClick={() => { if (text.trim()) { onAddNote(text.trim()); setText(''); } }}>Save note</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '1rem' }}>
            {patient.notes.length ? [...patient.notes].reverse().map((n, i) => (
              <div key={i} style={{ border: '0.5px solid var(--color-border-tertiary)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
                <div style={{ fontSize: '11px', color: 'var(--color-text-tertiary)', marginBottom: '4px' }}>{n.time}</div>
                <div style={{ fontSize: '13px' }}>{n.text}</div>
              </div>
            )) : <div style={{ fontSize: '13px', color: 'var(--color-text-tertiary)' }}>No notes yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function AddPatientModal({ isOpen, onClose, patient, onSave, activeDepartment }) {
  const [data, setData] = useState({});

  if (!isOpen) return null;

  // Initialize data when modal opens
  if (Object.keys(data).length === 0) {
    if (patient) {
      setData({ ...patient });
    } else {
      setData({ status: 'stable', date: new Date().toISOString().split('T')[0], gender: '', blood: '', department: activeDepartment || 'General Ward' });
    }
  }

  const handleChange = (e) => setData({ ...data, [e.target.name]: e.target.value });

  return (
    <div className={`modal-overlay ${isOpen ? 'open' : ''}`}>
      <div className="modal">
        <div className="modal-hdr">
          <span className="modal-hdr-title">{patient ? 'Edit Patient' : 'Admit new patient'}</span>
          <button className="modal-close" onClick={() => { setData({}); onClose(); }}>×</button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-group full"><label>Full name *</label><input name="name" value={data.name || ''} onChange={handleChange} placeholder="e.g. Priya Sharma" /></div>
            <div className="form-group full"><label>Admit to Department *</label>
              <select name="department" value={data.department || activeDepartment} onChange={handleChange}>
                <option>Cardiology</option><option>Neurology</option><option>Intensive Care Unit (ICU)</option>
                <option>Orthopedics</option><option>Pediatrics</option><option>Physiotherapy</option>
                <option>Smart Pharmacy</option><option>General Ward</option>
              </select>
            </div>
            <div className="form-group"><label>Age *</label><input name="age" type="number" value={data.age || ''} onChange={(e) => setData({ ...data, age: parseInt(e.target.value) || '' })} placeholder="e.g. 42" min="0" max="120" /></div>
            <div className="form-group"><label>Gender</label>
              <select name="gender" value={data.gender || ''} onChange={handleChange}><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select>
            </div>
            <div className="form-group"><label>Blood group</label>
              <select name="blood" value={data.blood || ''} onChange={handleChange}><option value="">Select</option><option>A+</option><option>A−</option><option>B+</option><option>B−</option><option>O+</option><option>O−</option><option>AB+</option><option>AB−</option></select>
            </div>
            <div className="form-group"><label>Bed number</label><input name="bed" value={data.bed || ''} onChange={handleChange} placeholder="e.g. B-12" /></div>
            <div className="form-group"><label>Admission date</label><input name="date" type="date" value={data.date || ''} onChange={handleChange} /></div>
            <div className="form-group"><label>Diagnosis</label><input name="diag" value={data.diag || ''} onChange={handleChange} placeholder="e.g. Hypertension" /></div>
            <div className="form-group"><label>Status</label>
              <select name="status" value={data.status || 'stable'} onChange={handleChange}><option value="stable">Stable</option><option value="critical">Critical</option><option value="obs">Under observation</option><option value="discharge">Ready for discharge</option></select>
            </div>
            <div className="form-group full"><label>Allergies</label><input name="allergy" value={data.allergy || ''} onChange={handleChange} placeholder="e.g. Penicillin, Aspirin" /></div>
            <div className="form-group full"><label>Attending physician</label><input name="doc" value={data.doc || ''} onChange={handleChange} placeholder="e.g. Dr. Mehta" /></div>
          </div>
          <div className="action-row">
            <button className="btn-sec" onClick={() => { setData({}); onClose(); }}>Cancel</button>
            <button className="btn-primary" onClick={() => {
              if (!data.name || !data.age) return;
              onSave(data);
              setData({});
            }}>{patient ? 'Save Changes' : 'Admit patient'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddDosageModal({ isOpen, onClose, onSave }) {
  const [data, setData] = useState({ freq: 'Once daily', route: 'Oral', start: new Date().toISOString().split('T')[0] });

  if (!isOpen) return null;

  const handleChange = (e) => setData({ ...data, [e.target.name]: e.target.value });

  return (
    <div className={`modal-overlay ${isOpen ? 'open' : ''}`}>
      <div className="modal">
        <div className="modal-hdr">
          <span className="modal-hdr-title">Add medication</span>
          <button className="modal-close" onClick={() => { setData({ freq: 'Once daily', route: 'Oral', start: new Date().toISOString().split('T')[0] }); onClose(); }}>×</button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-group full"><label>Medication name *</label><input name="name" value={data.name || ''} onChange={handleChange} placeholder="e.g. Metformin 500mg" /></div>
            <div className="form-group"><label>Dosage</label><input name="dose" value={data.dose || ''} onChange={handleChange} placeholder="e.g. 500mg" /></div>
            <div className="form-group"><label>Frequency</label>
              <select name="freq" value={data.freq || 'Once daily'} onChange={handleChange}><option>Once daily</option><option>Twice daily</option><option>Three times daily</option><option>Every 6 hours</option><option>Every 8 hours</option><option>As needed</option><option>Weekly</option></select>
            </div>
            <div className="form-group"><label>Route</label>
              <select name="route" value={data.route || 'Oral'} onChange={handleChange}><option>Oral</option><option>IV</option><option>IM</option><option>Topical</option><option>Subcutaneous</option><option>Sublingual</option></select>
            </div>
            <div className="form-group"><label>Duration</label><input name="dur" value={data.dur || ''} onChange={handleChange} placeholder="e.g. 7 days" /></div>
            <div className="form-group full"><label>Instructions</label><input name="instr" value={data.instr || ''} onChange={handleChange} placeholder="e.g. Take after meals" /></div>
            <div className="form-group"><label>Start date</label><input name="start" type="date" value={data.start || ''} onChange={handleChange} /></div>
            <div className="form-group"><label>Prescribed by</label><input name="doc" value={data.doc || ''} onChange={handleChange} placeholder="e.g. Dr. Mehta" /></div>
          </div>
          <div className="action-row">
            <button className="btn-sec" onClick={() => { setData({ freq: 'Once daily', route: 'Oral', start: new Date().toISOString().split('T')[0] }); onClose(); }}>Cancel</button>
            <button className="btn-primary" onClick={() => {
              if (!data.name) return;
              onSave(data);
              setData({ freq: 'Once daily', route: 'Oral', start: new Date().toISOString().split('T')[0] });
            }}>Add medication</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DispenserTab({ patient }) {
  const [activeStep, setActiveStep] = useState(0);
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    let interval;
    if (activeStep > 0 && activeStep < 4) {
      interval = setTimeout(() => {
        setLogs(prev => [...prev, `[${new Date().toLocaleTimeString('en-US', {hour12: false})}] System: Workflow transition to step ${activeStep + 1}...`]);
        setActiveStep(prev => prev + 1);
      }, 2000);
    } else if (activeStep === 4) {
      interval = setTimeout(() => {
         setLogs(prev => [...prev, `[${new Date().toLocaleTimeString('en-US', {hour12: false})}] Success: Medication dispensed securely.`]);
         setTimeout(() => setActiveStep(0), 4000);
      }, 2000);
    }
    return () => clearTimeout(interval);
  }, [activeStep]);

  const startDispensing = () => {
    if(!patient || patient.dosages.length === 0) {
      setLogs(prev => [...prev, `[${new Date().toLocaleTimeString('en-US', {hour12: false})}] Error: Patient has no assigned medications.`]);
      return;
    }
    setLogs([
      `[${new Date().toLocaleTimeString('en-US', {hour12: false})}] Init: Requesting medication for ${patient.name}...`, 
      `[${new Date().toLocaleTimeString('en-US', {hour12: false})}] System: Dispenser activation initiated.`
    ]);
    setActiveStep(1);
  };

  const steps = [
    { title: "Idle", desc: "Waiting for req", icon: "⏸️" },
    { title: "Auth", desc: "Verify ID", icon: "🔐" },
    { title: "Fetch", desc: "Get from slot", icon: "⚙️" },
    { title: "Dispense", desc: "Release meds", icon: "💊" },
    { title: "Done", desc: "Success", icon: "✅" }
  ];

  if (!patient) return <div id="dispenserTab"><div className="panel glass-panel"><div className="panel-header"><span className="panel-title">Smart Dispenser Control</span></div><div className="panel-body"><div className="empty-state">Select a patient to interact with the dispenser</div></div></div></div>;

  return (
    <div id="dispenserTab" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="panel glass-panel">
         <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span className="panel-title">Real-time System Logs</span>
              <span className="badge badge-stable">Live Connection</span>
            </div>
            <button className="btn-primary" onClick={startDispensing} disabled={activeStep > 0}>
               {activeStep > 0 ? 'Dispensing Active...' : 'Simulate Dispensing'}
            </button>
         </div>
         <div className="panel-body">
            <div className="log-box">
               {logs.length === 0 ? <div style={{ color: '#10b981' }}>// Awaiting secure handshake with Dispenser Hardware...</div> : 
                  logs.map((log, i) => <div key={i} className="log-entry">{log}</div>)
               }
            </div>
         </div>
      </div>
    </div>
  );
}

function HospitalHeader({ showSignOut = true, user, activePage = 'staff', onNavigate, isEmergency, toggleEmergency }) {
  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'departments', label: 'Departments' },
    { id: 'patient-portal', label: 'Patient Portal' },
    { id: 'staff', label: 'Staff Portal' }
  ];

  return (
    <header className="hospital-global-hdr" style={{ borderBottom: isEmergency ? '4px solid #ef4444' : 'none', transition: 'all 0.3s' }}>
      <div className="hdr-container">
        <div className="hdr-logo">
           <svg width="32" height="32" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
             <path d="M50 95 C 10 90, 10 35, 45 10 C 25 35, 25 70, 50 95 Z" fill={isEmergency ? "#ef4444" : "#10b981"}/>
             <path d="M55 12 C 85 15, 95 40, 55 90 C 85 65, 80 25, 55 12 Z" fill="#ffffff"/>
             <path d="M 44 35 h 12 v 12 h 12 v 12 h -12 v 12 h -12 v -12 h -12 v -12 h 12 z" fill="#ffffff" />
           </svg>
           <span>Sanjeevani Health Group</span>
        </div>
        <nav className="hdr-nav">
          {navItems.map(item => (
             <a
               key={item.id}
               href="#"
               onClick={(e) => { e.preventDefault(); if (onNavigate) onNavigate(item.id); }}
               className={activePage === item.id ? 'active' : ''}
               style={{ color: isEmergency && activePage === item.id ? '#fef2f2' : '' }}
             >
               {item.label}
             </a>
          ))}
        </nav>
        <div className="hdr-user" style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
           <button onClick={toggleEmergency} className={`btn-primary ${isEmergency ? 'emergency-flash' : ''}`} style={{ background: isEmergency ? '#ef4444' : '#fee2e2', color: isEmergency ? '#fff' : '#b91c1c', border: '1px solid #fca5a5', padding: '6px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.3s', boxShadow: 'none' }}>
             {isEmergency ? '⚠️ CRITICAL ALERT ACTIVE' : 'Simulate Emergency'}
           </button>
           {showSignOut ? (
             <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                 <div className="hdr-avatar" title="Sign Out" onClick={() => signOut(auth)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" strokeWidth="2.5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round"/></svg>
                 </div>
             </div>
           ) : (
             <div className="hdr-avatar">
               <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
             </div>
           )}
        </div>
      </div>
    </header>
  );
}

function LoginScreen() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      setError(err.message.replace('Firebase: ', '').replace(/\\(.*?\\)/, '').trim());
    }
    setLoading(false);
  };

  return (
    <main className="site-content-wrapper" style={{ alignItems: 'center' }}>
      <div className="login-card glass-panel" style={{ width: '420px', padding: '3rem 2.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', background: '#fff', boxShadow: '0 20px 40px rgba(6, 78, 59, 0.08)' }}>
         <div style={{ textAlign: 'center' }}>
            <div className="logo-icon" style={{ margin: '0 auto 1.5rem auto', width: '56px', height: '56px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 2v20M2 12h20" strokeLinecap="round" color="#10b981"/></svg>
            </div>
            <h2 style={{ color: 'var(--color-primary)', fontSize: '24px', marginBottom: '8px', letterSpacing: '-0.02em' }}>Staff Portal Authentication</h2>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', fontWeight: '500' }}>Securely access Sanjeevani Ward Data</p>
         </div>

         {error && <div style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', padding: '12px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: '600' }}>{error}</div>}

         <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
           <div className="form-group">
             <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Email Address</label>
             <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="doctor@sanjeevani.com" style={{ padding: '14px' }} />
           </div>
           <div className="form-group">
             <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>Password</label>
             <input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" style={{ padding: '14px' }} />
           </div>
           
           <button type="submit" className="btn-primary" style={{ marginTop: '0.5rem', padding: '14px', fontSize: '15px' }} disabled={loading}>
             {loading ? 'Authenticating...' : (isLogin ? 'Sign In Securely' : 'Register Account')}
           </button>
         </form>

         <div style={{ textAlign: 'center', fontSize: '13px', marginTop: '1rem', borderTop: '1px solid var(--color-border)', paddingTop: '1.5rem' }}>
           <span style={{ color: 'var(--color-text-muted)' }}>{isLogin ? "Need a test account? " : "Already have an account? "}</span>
           <span onClick={() => setIsLogin(!isLogin)} style={{ color: 'var(--color-accent-hover)', cursor: 'pointer', fontWeight: '700' }}>
             {isLogin ? 'Register Here' : 'Sign In'}
           </span>
         </div>
      </div>
    </main>
  );
}

function HospitalFooter() {
  return (
    <footer className="hospital-global-ftr">
       <div className="ftr-grid">
          <div className="ftr-brand">
             <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1rem' }}>
                <svg width="28" height="28" viewBox="0 0 100 100" fill="none"><path d="M50 95 C 10 90, 10 35, 45 10 C 25 35, 25 70, 50 95 Z" fill="#10b981"/><path d="M55 12 C 85 15, 95 40, 55 90 C 85 65, 80 25, 55 12 Z" fill="#064e3b"/><path d="M 44 35 h 12 v 12 h 12 v 12 h -12 v 12 h -12 v -12 h -12 v -12 h 12 z" fill="#064e3b" /></svg>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-primary)' }}>Sanjeevani</span>
             </div>
             <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: 1.7, maxWidth: '280px' }}>Pioneering intelligent healthcare with automated dispensing, real-time monitoring, and AI-driven clinical insights.</p>
          </div>
          <div className="ftr-col">
             <h4>Quick Links</h4>
             <a href="#">Home</a>
             <a href="#">Departments</a>
             <a href="#">Patient Portal</a>
             <a href="#">Staff Portal</a>
          </div>
          <div className="ftr-col">
             <h4>Departments</h4>
             <a href="#">Cardiology</a>
             <a href="#">Neurology</a>
             <a href="#">Pediatrics</a>
             <a href="#">Orthopedics</a>
          </div>
          <div className="ftr-col">
             <h4>Contact Us</h4>
             <span>📍 Sanjeevani Campus, Sector 12, New Delhi</span>
             <span>📞 +91 11 2345 6789</span>
             <span>✉️ care@sanjeevani.health</span>
             <span>🕐 24/7 Emergency Services</span>
          </div>
       </div>
       <div className="ftr-bottom">
          <span>© 2026 Sanjeevani Health Group. All rights reserved.</span>
          <div className="ftr-socials">
             <span title="Twitter">𝕏</span>
             <span title="LinkedIn">in</span>
             <span title="Instagram">📷</span>
          </div>
       </div>
    </footer>
  );
}

function HistoryTab({ patient, onLogAdmin }) {
  if (!patient) return <div id="historyTab"><div className="panel glass-panel"><div className="panel-header"><span className="panel-title">Medication History Tracker</span></div><div className="panel-body"><div className="empty-state">Select a patient to view dosage history</div></div></div></div>;

  return (
    <div id="historyTab" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      
      <div className="panel glass-panel">
         <div className="panel-header" style={{ background: '#f8fafc' }}>
            <span className="panel-title" style={{ color: 'var(--color-primary)' }}>Pending Daily Dosages</span>
            <span className="badge badge-obs" style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>{patient.dosages.length} Active Prescriptions</span>
         </div>
         <div className="panel-body">
            {patient.dosages.length > 0 ? (
               <table style={{ width: '100%' }}>
                  <thead><tr><th>Medicine</th><th>Dose</th><th>Route</th><th>Action (Current Shift)</th></tr></thead>
                  <tbody>
                     {patient.dosages.map((med, i) => (
                        <tr key={i}>
                           <td style={{ fontWeight: '700', color: 'var(--color-text-main)' }}>{med.name}</td>
                           <td style={{ color: 'var(--color-text-muted)', fontWeight: '500' }}>{med.dose} · {med.freq}</td>
                           <td><span className="badge badge-stable" style={{ fontSize: '11px', padding: '2px 8px' }}>{med.route}</span></td>
                           <td>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                 <button onClick={() => onLogAdmin(med.name, 'GIVEN')} style={{ background: 'var(--color-primary-light)', padding: '6px 12px', border: '1px solid var(--color-accent)', borderRadius: '6px', cursor: 'pointer', color: 'var(--color-primary)', fontWeight: '600', fontSize: '12px', transition: 'all 0.2s' }} onMouseOver={(e) => e.currentTarget.style.background = 'var(--color-accent-light)'} onMouseOut={(e) => e.currentTarget.style.background = 'var(--color-primary-light)'}>✓ Mark Given</button>
                                 <button onClick={() => onLogAdmin(med.name, 'MISSED')} style={{ background: '#fef2f2', padding: '6px 12px', border: '1px solid #fecaca', borderRadius: '6px', cursor: 'pointer', color: '#b91c1c', fontWeight: '600', fontSize: '12px', transition: 'all 0.2s' }} onMouseOver={(e) => e.currentTarget.style.background = '#fee2e2'} onMouseOut={(e) => e.currentTarget.style.background = '#fef2f2'}>✗ Missed</button>
                              </div>
                           </td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            ) : <div className="empty-state" style={{ padding: '2rem' }}>No active prescriptions to administer.</div>}
         </div>
      </div>

      <div className="panel glass-panel">
         <div className="panel-header" style={{ background: '#f8fafc' }}>
            <span className="panel-title" style={{ color: 'var(--color-primary)' }}>Administration Log</span>
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: '600' }}>Immutable Record</span>
         </div>
         <div className="panel-body">
            {patient.history && patient.history.length > 0 ? (
               <table style={{ width: '100%' }}>
                  <thead><tr><th>Time</th><th>Medicine</th><th>Status</th><th>Logged By</th></tr></thead>
                  <tbody>
                     {[...patient.history].reverse().map((log, i) => (
                        <tr key={i}>
                           <td style={{ color: 'var(--color-text-subtle)', fontWeight: '600', fontSize: '13px' }}>{log.time}</td>
                           <td style={{ fontWeight: '700', color: 'var(--color-text-main)' }}>{log.medName}</td>
                           <td>
                              <span className={`badge ${log.action === 'GIVEN' ? 'badge-stable' : 'badge-critical'}`}>
                                 {log.action}
                              </span>
                           </td>
                           <td style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: '500' }}>Clinical Staff</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            ) : <div className="empty-state" style={{ padding: '2rem' }}>No medication history tracked yet.</div>}
         </div>
      </div>

    </div>
  );
}

function DepartmentsPage({ onSelectDepartment }) {
  const depts = [
    { title: "General Ward", desc: "Standard Patient Admissions", head: "Dr. P. Kumar", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><rect x="3" y="6" width="18" height="12" rx="2" ry="2"/><path d="M3 12h18"/><path d="M8 6v6"/><path d="M16 6v6"/></svg>) },
    { title: "Cardiology", desc: "Heart & Vascular Center", head: "Dr. A. Sharma", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>) },
    { title: "Neurology", desc: "Brain & Spine Surgery", head: "Dr. M. Patel", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 3a7 7 0 0 0-7 7v4"/><path d="M19 10a7 7 0 0 0-7-7"/><circle cx="12" cy="11" r="3"/><path d="M12 14v7"/><path d="M9 18h6"/></svg>) },
    { title: "Intensive Care Unit (ICU)", desc: "Critical Care & Trauma", head: "Dr. S. Reddy", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>) },
    { title: "Orthopedics", desc: "Bone & Joint Center", head: "Dr. K. Singh", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M3 15v4c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2v-4M17 9l-5 5-5-5M12 12V3"/></svg>) },
    { title: "Pediatrics", desc: "Children's Health & Nursery", head: "Dr. R. Desai", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="7" r="4"/><path d="M5 22v-5l7-4 7 4v5"/></svg>) },
    { title: "Physiotherapy", desc: "Rehabilitation & Mobility", head: "Dr. L. Fernandez", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="5" r="3"/><path d="m14.5 10.5-2-2-4 4"/><path d="M14 14.5 12 17l-3-1"/></svg>) },
    { title: "Smart Pharmacy", desc: "Automated Dispensing Lab", head: "Eng. V. Kumar", icon: (<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>) }
  ];

  return (
    <main className="departments-page">
       <div className="dept-hero">
          <h1>Centers of Medical Excellence</h1>
          <p>World-class specialized care integrated with real-time health data monitoring and intelligent dispensing systems.</p>
       </div>
       <div className="dept-grid">
          {depts.map((d, i) => (
             <div key={i} className="dept-card glass-panel" onClick={() => onSelectDepartment(d.title)}>
                <div className="dept-icon">
                   {d.icon}
                </div>
                <h3>{d.title}</h3>
                <p>{d.desc}</p>
                <div className="dept-head">Head of Dept: {d.head}</div>
             </div>
          ))}
       </div>
    </main>
  );
}

function HomePage({ onNavigate }) {


  const features = [
    { icon: '💊', title: 'Smart Dispensing', desc: 'ESP32-powered automated medicine delivery ensures the right dose reaches the right patient — zero manual errors.', color: '#10b981', bg: '#d1fae5' },
    { icon: '📡', title: 'Real-Time Monitoring', desc: 'Live patient vitals, AI-driven anomaly detection, and instant alerts across all departments.', color: '#0284c7', bg: '#e0f2fe' },
    { icon: '🔐', title: 'Digital Records', desc: 'Immutable Firebase-backed patient history with encrypted clinical workflows and audit trails.', color: '#8b5cf6', bg: '#ede9fe' },
    { icon: '🚨', title: 'Emergency Response', desc: 'Instant critical condition alerts that propagate across the entire hospital network in real-time.', color: '#ef4444', bg: '#fee2e2' }
  ];

  const deptPills = ['General Ward', 'Cardiology', 'Neurology', 'ICU', 'Orthopedics', 'Pediatrics', 'Physiotherapy', 'Smart Pharmacy'];

  return (
    <div className="home-page">
      {/* HERO */}
      <section className="hero-section">
        <div className="hero-bg-orbs">
          <div className="orb orb-1"></div>
          <div className="orb orb-2"></div>
          <div className="orb orb-3"></div>
        </div>
        <div className="hero-content">
          <div className="hero-badge">🏥 Trusted by 1,200+ Families</div>
          <h1 className="hero-title">Your Health,<br/><span className="gradient-text">Our Priority</span></h1>
          <p className="hero-subtitle">Sanjeevani combines cutting-edge automation, AI-driven diagnostics, and compassionate care to deliver a healthcare experience unlike any other.</p>
          <div className="hero-ctas">
            <button className="cta-primary" onClick={() => onNavigate('departments')}>Explore Departments</button>
            <button className="cta-secondary" onClick={() => onNavigate('staff')}>Staff Portal →</button>
          </div>
        </div>
      </section>



      {/* WHY SANJEEVANI */}
      <section className="features-section">
        <div className="section-header">
          <h2 className="section-title">Why <span className="gradient-text" style={{ fontSize: 'inherit' }}>Sanjeevani</span>?</h2>
          <p className="section-sub">Innovation at every level of patient care</p>
        </div>
        <div className="features-grid">
          {features.map((f, i) => (
            <div key={i} className="feature-card glass-panel">
              <div className="feature-icon" style={{ background: f.bg, color: f.color }}>{f.icon}</div>
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* DEPARTMENTS STRIP */}
      <section className="dept-strip-section">
        <div className="section-header">
          <h2 className="section-title">Our Departments</h2>
          <p className="section-sub">Click on any department to explore its dedicated ward</p>
        </div>
        <div className="dept-pills">
          {deptPills.map((d, i) => (
            <button key={i} className="dept-pill" onClick={() => onNavigate('departments')}>{d}</button>
          ))}
        </div>
      </section>

      {/* CTA BANNER */}
      <section className="cta-banner">
        <div className="cta-banner-content">
          <h2>Experience the Future of Healthcare</h2>
          <p>Access real-time patient data, AI-powered insights, and automated dispensing — all in one platform.</p>
          <button className="cta-primary" onClick={() => onNavigate('patient-portal')}>View Patient Portal</button>
        </div>
      </section>
    </div>
  );
}

function PatientPortalPage({ patients }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterWard, setFilterWard] = useState('All Wards');

  const filteredPatients = patients.filter(p => {
    const matchesSearch = (p.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || p.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesWard = filterWard === 'All Wards' || p.department === filterWard;
    return matchesSearch && matchesWard;
  });

  return (
    <div className="registry-page">
      <div className="registry-header-area">
        <div>
          <h1 className="gradient-text" style={{ fontSize: '2.5rem', marginBottom: '0.5rem', textAlign: 'left', backgroundSize: '200% auto' }}>Global Patient Registry</h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '1.1rem' }}>Real-time cross-department monitoring and medication tracking.</p>
        </div>
        <div className="registry-controls">
          <div className="search-box glass-panel">
             <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
             <input type="text" placeholder="Search by patient name..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </div>
          <select value={filterWard} onChange={(e) => setFilterWard(e.target.value)} className="ward-filter glass-panel">
             <option>All Wards</option><option>General Ward</option><option>Cardiology</option><option>Neurology</option>
             <option>Intensive Care Unit (ICU)</option><option>Orthopedics</option><option>Pediatrics</option>
             <option>Physiotherapy</option><option>Smart Pharmacy</option>
          </select>
        </div>
      </div>

      <div className="registry-table-container glass-panel">
        <table className="registry-table">
          <thead>
            <tr>
              <th>Patient</th>
              <th>Department</th>
              <th>Status</th>
              <th>Active Prescriptions</th>
              <th>Doses Administered</th>
              <th>Admitted On</th>
            </tr>
          </thead>
          <tbody>
            {filteredPatients.length > 0 ? filteredPatients.map((p) => {
               const givenCount = p.history ? p.history.filter(h => h.action === 'GIVEN').length : 0;
               const missedCount = p.history ? p.history.filter(h => h.action === 'MISSED').length : 0;
               return (
                  <tr key={p.id}>
                     <td>
                       <div className="reg-patient">
                         <div className="reg-avatar">{getInitials(p.name || 'Unknown')}</div>
                         <div>
                            <div className="reg-name">{p.name}</div>
                            <div className="reg-sub">Age: {p.age} | Bed: {p.bed || 'N/A'}</div>
                         </div>
                       </div>
                     </td>
                     <td><span className="badge badge-obs" style={{ backgroundColor: 'rgba(125, 211, 252, 0.15)', color: '#0284c7' }}>{p.department}</span></td>
                     <td><StatusBadge status={p.status || 'stable'} /></td>
                     <td>
                        <div className="reg-meds">
                           <span className="med-count">{p.dosages ? p.dosages.length : 0} Active</span>
                           <div className="med-list">{p.dosages?.map(d => d.medName).join(', ') || 'None'}</div>
                        </div>
                     </td>
                     <td>
                        <div className="reg-doses">
                           <span className="dose-success">{givenCount} Given</span>
                           {missedCount > 0 && <span className="dose-missed">• {missedCount} Missed</span>}
                        </div>
                     </td>
                     <td style={{ color: 'var(--color-text-muted)', fontSize: '13px', fontWeight: '500' }}>
                        {p.date}
                     </td>
                  </tr>
               )
            }) : (
               <tr><td colSpan="6" className="empty-state">No patients matching this criteria.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default App;
