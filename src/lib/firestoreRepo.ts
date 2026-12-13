import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  type Budget,
  type Expense,
  type Friend,
  type GroupExpense,
  type SavingsContribution,
  type SavingsGoal,
  type Settlement,
  type SplitGroup,
  type Transaction,
  type TransactionStatus,
  type UserProfile,
} from '../shared/types.ts';
import { DEMO_AVATARS, buildDemoSeedBundle } from '../shared/seedData.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function ensureFirestoreUserProfile(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const email = firebaseUser.email ?? 'user@upismartpay.com';
    const rawHandle = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase() || 'user';
    const profile: UserProfile = {
      uid,
      email,
      displayName: (firebaseUser.displayName || 'SmartPay User').slice(0, 100),
      upiHandle: `${rawHandle}@upismartpay`,
      demoWalletBalancePaise: 2500000,
      monthlyIncomePaise: 0,
      avatarUrl: firebaseUser.photoURL || DEMO_AVATARS.primary,
      notificationsEnabled: true,
      privacyShareAnalytics: true,
      seededDemoData: false,
    };

    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface WorkspaceDataset {
  profile: UserProfile;
  transactions: Transaction[];
  expenses: Expense[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  contributions: SavingsContribution[];
  friends: Friend[];
  groups: SplitGroup[];
  groupExpenses: GroupExpense[];
  settlements: Settlement[];
}

export async function loadFirestoreWorkspace(firebaseUser: User): Promise<WorkspaceDataset> {
  const uid = firebaseUser.uid;
  const profile = await ensureFirestoreUserProfile(firebaseUser);

  const listSubcollection = async <T>(sub: string, orderField?: string): Promise<T[]> => {
    const colPath = `users/${uid}/${sub}`;
    try {
      const colRef = collection(db, 'users', uid, sub);
      const q = orderField
        ? query(colRef, where('userId', '==', uid), orderBy(orderField, 'desc'), limit(50))
        : query(colRef, where('userId', '==', uid), limit(50));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  };

  const [transactions, expenses, budgets, savingsGoals, friends, groups, settlements] = await Promise.all([
    listSubcollection<Transaction>('transactions', 'createdAt'),
    listSubcollection<Expense>('expenses', 'createdAt'),
    listSubcollection<Budget>('budgets'),
    listSubcollection<SavingsGoal>('savingsGoals'),
    listSubcollection<Friend>('friends'),
    listSubcollection<SplitGroup>('groups'),
    listSubcollection<Settlement>('settlements', 'createdAt'),
  ]);

  const groupExpenses: GroupExpense[] = [];
  for (const grp of groups.slice(0, 10)) {
    const gPath = `users/${uid}/groups/${grp.id}/expenses`;
    try {
      const q = query(
        collection(db, 'users', uid, 'groups', grp.id, 'expenses'),
        where('userId', '==', uid),
        limit(30)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        groupExpenses.push(d.data() as GroupExpense);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, gPath);
    }
  }

  const contributions: SavingsContribution[] = [];
  for (const goal of savingsGoals.slice(0, 10)) {
    const cPath = `users/${uid}/savingsGoals/${goal.id}/contributions`;
    try {
      const q = query(
        collection(db, 'users', uid, 'savingsGoals', goal.id, 'contributions'),
        where('userId', '==', uid),
        limit(20)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        contributions.push(d.data() as SavingsContribution);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, cPath);
    }
  }

  return {
    profile,
    transactions,
    expenses,
    budgets,
    savingsGoals,
    contributions,
    friends,
    groups,
    groupExpenses,
    settlements,
  };
}

export async function seedFirestoreDemoData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    const current = snap.data() as UserProfile | undefined;
    if (current?.seededDemoData) {
      return;
    }

    const bundle = buildDemoSeedBundle(uid);
    const batch = writeBatch(db);

    batch.update(userRef, {
      seededDemoData: true,
      demoWalletBalancePaise: 4285000,
      monthlyIncomePaise: 8500000,
      updatedAt: serverTimestamp(),
    });

    for (const tx of bundle.transactions) {
      batch.set(doc(db, 'users', uid, 'transactions', tx.id), {
        ...tx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const exp of bundle.expenses) {
      batch.set(doc(db, 'users', uid, 'expenses', exp.id), {
        ...exp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const bdg of bundle.budgets) {
      batch.set(doc(db, 'users', uid, 'budgets', bdg.id), {
        ...bdg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const goal of bundle.savingsGoals) {
      batch.set(doc(db, 'users', uid, 'savingsGoals', goal.id), {
        ...goal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const contrib of bundle.contributions) {
      batch.set(doc(db, 'users', uid, 'savingsGoals', contrib.goalId, 'contributions', contrib.id), {
        ...contrib,
        createdAt: serverTimestamp(),
      });
    }
    for (const fr of bundle.friends) {
      batch.set(doc(db, 'users', uid, 'friends', fr.id), {
        ...fr,
        createdAt: serverTimestamp(),
      });
    }
    for (const grp of bundle.groups) {
      batch.set(doc(db, 'users', uid, 'groups', grp.id), {
        ...grp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const gexp of bundle.groupExpenses) {
      batch.set(doc(db, 'users', uid, 'groups', gexp.groupId, 'expenses', gexp.id), {
        ...gexp,
        createdAt: serverTimestamp(),
      });
    }
    for (const stl of bundle.settlements) {
      batch.set(doc(db, 'users', uid, 'settlements', stl.id), {
        ...stl,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createPendingTxInFirestore(uid: string, tx: Transaction): Promise<void> {
  const txId = sanitizeId(tx.id);
  const path = `users/${uid}/transactions/${txId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', txId), {
      ...tx,
      id: txId,
      userId: uid,
      status: 'Pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function finalizeVerifiedTxInFirestore(
  uid: string,
  tx: Transaction,
  verifiedStatus: TransactionStatus,
  currentWalletPaise: number
): Promise<void> {
  const txId = sanitizeId(tx.id);
  const path = `users/${uid}/transactions/${txId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'transactions', txId), {
      status: verifiedStatus,
      updatedAt: serverTimestamp(),
    });

    if (verifiedStatus === 'Successful' && tx.direction === 'debit') {
      const nextBalance = Math.max(0, currentWalletPaise - tx.amountPaise);
      batch.update(doc(db, 'users', uid), {
        demoWalletBalancePaise: nextBalance,
        updatedAt: serverTimestamp(),
      });

      const expId = sanitizeId(`exp_${txId}`);
      batch.set(doc(db, 'users', uid, 'expenses', expId), {
        id: expId,
        userId: uid,
        type: 'expense',
        title: tx.counterpartyName,
        category: tx.category,
        amountPaise: tx.amountPaise,
        expenseDate: tx.txDate,
        notes: `UPI Ref ${tx.referenceId} (Simulated Sandbox)`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveExpenseInFirestore(uid: string, expense: Expense, isNew: boolean): Promise<void> {
  const expId = sanitizeId(expense.id);
  const path = `users/${uid}/expenses/${expId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'expenses', expId), {
        ...expense,
        id: expId,
        userId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'expenses', expId), {
        type: expense.type,
        title: expense.title,
        category: expense.category,
        amountPaise: expense.amountPaise,
        expenseDate: expense.expenseDate,
        notes: expense.notes ?? '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteExpenseInFirestore(uid: string, expenseId: string): Promise<void> {
  const expId = sanitizeId(expenseId);
  const path = `users/${uid}/expenses/${expId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', expId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveBudgetInFirestore(uid: string, budget: Budget, isNew: boolean): Promise<void> {
  const bId = sanitizeId(budget.id);
  const path = `users/${uid}/budgets/${bId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'budgets', bId), {
        ...budget,
        id: bId,
        userId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'budgets', bId), {
        limitPaise: budget.limitPaise,
        monthKey: budget.monthKey,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function createSavingsGoalInFirestore(uid: string, goal: SavingsGoal): Promise<void> {
  const gId = sanitizeId(goal.id);
  const path = `users/${uid}/savingsGoals/${gId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'savingsGoals', gId), {
      ...goal,
      id: gId,
      userId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addContributionInFirestore(
  uid: string,
  goal: SavingsGoal,
  contrib: SavingsContribution
): Promise<void> {
  const gId = sanitizeId(goal.id);
  const cId = sanitizeId(contrib.id);
  const path = `users/${uid}/savingsGoals/${gId}/contributions/${cId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'savingsGoals', gId, 'contributions', cId), {
      ...contrib,
      id: cId,
      userId: uid,
      goalId: gId,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid, 'savingsGoals', gId), {
      savedPaise: goal.savedPaise + contrib.amountPaise,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createFriendInFirestore(uid: string, friend: Friend): Promise<void> {
  const fId = sanitizeId(friend.id);
  const path = `users/${uid}/friends/${fId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'friends', fId), {
      ...friend,
      id: fId,
      userId: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createGroupInFirestore(uid: string, group: SplitGroup): Promise<void> {
  const gId = sanitizeId(group.id);
  const path = `users/${uid}/groups/${gId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'groups', gId), {
      ...group,
      id: gId,
      userId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addGroupExpenseInFirestore(uid: string, exp: GroupExpense): Promise<void> {
  const gId = sanitizeId(exp.groupId);
  const eId = sanitizeId(exp.id);
  const path = `users/${uid}/groups/${gId}/expenses/${eId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'groups', gId, 'expenses', eId), {
      id: eId,
      userId: uid,
      groupId: gId,
      title: exp.title,
      paidBy: exp.paidBy,
      totalPaise: exp.totalPaise,
      splitMode: exp.splitMode,
      settled: exp.settled,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createSettlementInFirestore(uid: string, stl: Settlement): Promise<void> {
  const sId = sanitizeId(stl.id);
  const path = `users/${uid}/settlements/${sId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'settlements', sId), {
      ...stl,
      id: sId,
      userId: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProfileInFirestore(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'upiHandle' | 'notificationsEnabled' | 'privacyShareAnalytics' | 'monthlyIncomePaise'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
