const firebaseConfig = {
    apiKey: "AIzaSyCxqBqTvs7OuSB5FrAlQdlcKVSrYlTaTVg",
    authDomain: "adizz9jaa.firebaseapp.com",
    projectId: "adizz9jaa",
    storageBucket: "adizz9jaa.firebasestorage.app",
    messagingSenderId: "287003498916",
    appId: "1:287003498916:web:0ca8cb5f5452b46c134931",
    measurementId: "G-Y7EKT3815F"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

let currentProfile = { username: "", avatar: "", following: [] };
let activeChatId = null;
let activeChatUid = null;
let activeGroupId = null;
let chatUnsubscribe = null;

function triggerSystemNotification(msg) {
    const pop = document.getElementById('notification-pop');
    pop.innerText = msg;
    pop.style.display = 'block';
    setTimeout(() => { pop.style.display = 'none'; }, 4000);
}

window.switchTab = function(tabId) {
    document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
    document.getElementById(tabId).style.display = 'block';
    document.getElementById('sidebar-drawer').style.display = 'none';
};

window.toggleSidebar = function() {
    const drawer = document.getElementById('sidebar-drawer');
    drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
};

// Auth Setup
document.getElementById('btn-signup').addEventListener('click', () => {
    auth.createUserWithEmailAndPassword(document.getElementById('email').value, document.getElementById('password').value)
        .then(res => setupInitialUserAccount(res.user)).catch(e => alert(e.message));
});
document.getElementById('btn-login').addEventListener('click', () => {
    auth.signInWithEmailAndPassword(document.getElementById('email').value, document.getElementById('password').value).catch(e => alert(e.message));
});
document.getElementById('btn-google').addEventListener('click', () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).then(res => setupInitialUserAccount(res.user)).catch(e => alert(e.message));
});
document.getElementById('btn-logout').addEventListener('click', () => { auth.signOut(); });

auth.onAuthStateChanged(user => {
    if (user) {
        document.getElementById('auth-container').style.display = 'none';
        document.getElementById('app-container').style.display = 'block';
        syncUserProfileData(user.uid);
        listenToFeedUpdates();
        syncNetworkDirectory();
        listenToStories();
        syncCommunityGroups();
    } else {
        document.getElementById('auth-container').style.display = 'block';
        document.getElementById('app-container').style.display = 'none';
    }
});

function setupInitialUserAccount(user) {
    db.collection('profiles').doc(user.uid).set({
        username: user.email.split('@')[0],
        avatar: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR8079l2078rly6K_7_IbyfK6I_Bmsu_A7_6w&s",
        uid: user.uid,
        email: user.email,
        following: []
    });
}

function syncUserProfileData(uid) {
    db.collection('profiles').doc(uid).onSnapshot(doc => {
        if(doc.exists) {
            currentProfile = doc.data();
            document.getElementById('settings-username').value = currentProfile.username;
            document.getElementById('settings-avatar-url').value = currentProfile.avatar;
            renderMyPersonalProfilePage();
            renderChatContacts();
        }
    });
}

window.saveUserProfileSettings = function() {
    db.collection('profiles').doc(auth.currentUser.uid).update({
        username: document.getElementById('settings-username').value,
        avatar: document.getElementById('settings-avatar-url').value
    }).then(() => { triggerSystemNotification("⚙️ Profile settings updated!"); switchTab('feed-tab'); });
};

function renderMyPersonalProfilePage() {
    document.getElementById('my-profile-page-view').innerHTML = `
        <div style="text-align:center;">
            <img src="${currentProfile.avatar}" style="width:90px; height:90px; border-radius:50%; border:3px solid #d93025;">
            <h2>${currentProfile.username}</h2>
            <p>${auth.currentUser.email}</p>
        </div>
    `;
}

// Global Main Feed Posts Engine
document.getElementById('btn-post').addEventListener('click', () => {
    const text = document.getElementById('post-text').value;
    const media = document.getElementById('post-media-url').value;
    const type = document.getElementById('post-type').value;
    if(!text.trim() && !media.trim()) return;

    db.collection('posts').add({
        text: text, mediaUrl: media, mediaType: type,
        uid: auth.currentUser.uid, author: currentProfile.username, avatar: currentProfile.avatar,
        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
        likes: [], dislikes: [], sharesCount: 0
    }).then(() => {
        triggerSystemNotification("📢 Post added to your feed!");
        document.getElementById('post-text').value = "";
        document.getElementById('post-media-url').value = "";
    });
});

function listenToFeedUpdates() {
    db.collection('posts').orderBy('timestamp', 'desc').onSnapshot(snap => {
        const feed = document.getElementById('feed');
        feed.innerHTML = "";
        snap.forEach(doc => {
            renderSinglePostCard(feed, doc, "main");
        });
    });
}

// Dynamic Post Rendering Engine (Handles Comments, Likes, Dislikes, Shares)
function renderSinglePostCard(targetElement, doc, context) {
    const data = doc.data();
    const pid = doc.id;
    let mediaTag = "";
    if(data.mediaUrl) {
        mediaTag = data.mediaType === "video" 
            ? `<video src="${data.mediaUrl}" controls style="width:100%; border-radius:8px; margin-top:8px; background:#000;"></video>` 
            : `<img src="${data.mediaUrl}" style="width:100%; border-radius:8px; margin-top:8px;">`;
    }

    const postBox = document.createElement('div');
    postBox.className = "post-card";
    postBox.innerHTML = `
        <div class="user-row"><img src="${data.avatar}" class="avatar-sm"><strong>${data.author}</strong></div>
        <p>${data.text}</p>${mediaTag}
        <div class="actions-row" style="margin-top:10px; display:flex; gap:5px; flex-wrap:wrap;">
            <button onclick="handlePostReaction('${pid}', 'likes', '${context}')">👍 Like (${data.likes ? data.likes.length : 0})</button>
            <button onclick="handlePostReaction('${pid}', 'dislikes', '${context}')">👎 Dislike (${data.dislikes ? data.dislikes.length : 0})</button>
            <button onclick="executePostSharePopup('${pid}', '${data.text}')">➡️ Share (${data.sharesCount || 0})</button>
        </div>
        <div class="comment-section" style="margin-top:10px; border-top:1px solid #f0f2f5; padding-top:8px;">
            <div id="comments-list-${pid}" class="comments-output-box"></div>
            <div class="input-row" style="margin-top:5px;">
                <input type="text" id="comment-input-${pid}" placeholder="Write a comment..." style="padding:6px; font-size:13px;">
                <button onclick="submitTextComment('${pid}')" style="width:auto; padding:6px 12px; background:#d93025; color:white; font-size:13px; margin:0;">Reply</button>
            </div>
        </div>
    `;
    targetElement.appendChild(postBox);
    syncCommentsLiveFeed(pid);
}

window.handlePostReaction = function(id, arrayName, context) {
    const uid = auth.currentUser.uid;
    const collection = context === "main" ? "posts" : "group_posts";
    const ref = db.collection(collection).doc(id);
    ref.get().then(doc => {
        if(doc.exists) {
            const arr = doc.data()[arrayName] || [];
            if(arr.includes(uid)) {
                ref.update({ [arrayName]: firebase.firestore.FieldValue.arrayRemove(uid) });
            } else {
                ref.update({ [arrayName]: firebase.firestore.FieldValue.arrayUnion(uid) });
                triggerSystemNotification("Reaction updated!");
            }
        }
    });
};

window.executePostSharePopup = function(id, textSnippet) {
    const choice = confirm(`Do you want to share this post to a Group wall?\n(Click OK for Group Wall, Cancel to share to your profile feed)`);
    if(choice) {
        const groupName = prompt("Enter the exact name of the group you want to share this to:");
        if(!groupName) return;
        db.collection('groups').where("name", "==", groupName).get().then(snap => {
            if(!snap.empty) {
                const gid = snap.docs[0].id;
                db.collection('group_posts').add({
                    text: `[Shared Post]: ${textSnippet}`,
                    groupId: gid, uid: auth.currentUser.uid, author: currentProfile.username, avatar: currentProfile.avatar,
                    timestamp: firebase.firestore.FieldValue.serverTimestamp(), likes: [], dislikes: [], sharesCount: 0
                }).then(() => {
                    db.collection('posts').doc(id).update({ sharesCount: firebase.firestore.FieldValue.increment(1) });
                    triggerSystemNotification("Shared to Group Wall successfully!");
                });
            } else { alert("Group not found!"); }
        });
    } else {
        db.collection('posts').add({
            text: `[Shared Post]: ${textSnippet}`,
            uid: auth.currentUser.uid, author: currentProfile.username, avatar: currentProfile.avatar,
            timestamp: firebase.firestore.FieldValue.serverTimestamp(), likes: [], dislikes: [], sharesCount: 0
        }).then(() => {
            db.collection('posts').doc(id).update({ sharesCount: firebase.firestore.FieldValue.increment(1) });
            triggerSystemNotification("Shared to your feed profile!");
        });
    }
};

window.submitTextComment = function(pid) {
    const field = document.getElementById(`comment-input-${pid}`);
    if(!field.value.trim()) return;
    db.collection('posts').doc(pid).collection('comments').add({
        text: field.value, author: currentProfile.username, timestamp: Date.now()
    }).then(() => field.value = "");
};

function syncCommentsLiveFeed(pid) {
    db.collection('posts').doc(pid).collection('comments').orderBy('timestamp', 'asc').onSnapshot(snap => {
        const out = document.getElementById(`comments-list-${pid}`);
        if(out) {
            out.innerHTML = "";
            snap.forEach(c => {
                out.innerHTML += `<p style="font-size:13px; margin:3px 0; background:#f0f2f5; padding:4px 8px; border-radius:6px;"><strong>${c.data().author}:</strong> ${c.data().text}</p>`;
            });
        }
    });
}

// Contacts Filtered Direct Chat Channel Messaging
function renderChatContacts() {
    const box = document.getElementById('chat-contacts-list');
    box.innerHTML = "";
    if(!currentProfile.following || currentProfile.following.length === 0) {
        box.innerHTML = `<p class="empty-state">No contacts available. Follow members in the directory to chat!</p>`;
        return;
    }
    currentProfile.following.forEach(targetUid => {
        db.collection('profiles').doc(targetUid).get().then(doc => {
            if(doc.exists) {
                const p = doc.data();
                const div = document.createElement('div');
                div.className = "user-card-item";
                div.style.cursor = "pointer";
                div.onclick = () => openDirectPrivateChatWindow(p.uid, p.username);
                div.innerHTML = `<img src="${p.avatar}" class="avatar-sm"> <span><strong>${p.username}</strong></span> (Tap to Chat)`;
                box.appendChild(div);
            }
        });
    });
}

function openDirectPrivateChatWindow(targetUid, targetName) {
    activeChatUid = targetUid;
    document.getElementById('active-chat-target-name').innerText = `Conversation with: ${targetName}`;
    document.getElementById('active-chat-window').style.display = 'block';
    
    const myUid = auth.currentUser.uid;
    activeChatId = myUid < targetUid ? `${myUid}_${targetUid}` : `${targetUid}_${myUid}`;
    
    if(chatUnsubscribe) chatUnsubscribe();
    chatUnsubscribe = db.collection('messages').where("chatId", "==", activeChatId).orderBy("timestamp", "asc")
        .onSnapshot(snap => {
            const box = document.getElementById('chat-messages');
            box.innerHTML = "";
            snap.forEach(m => {
                const d = m.data();
                box.innerHTML += `<p><strong>${d.sender}:</strong> ${d.msg}</p>`;
            });
            box.scrollTop = box.scrollHeight;
        });
}

document.getElementById('btn-send-chat').addEventListener('click', () => {
    const input = document.getElementById('chat-input');
    if(!input.value.trim() || !activeChatId) return;
    db.collection('messages').add({
        chatId: activeChatId, msg: input.value, sender: currentProfile.username, timestamp: firebase.firestore.FieldValue.serverTimestamp()
    }).then(() => input.value = "");
});

// Device Camera Permissions Hardware Call Pipeline
let hardwareStream;
window.requestPermissionsAndCall = function(mode) {
    navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' }).then(stream => {
        hardwareStream = stream;
        document.getElementById('video-grid').style.display = 'grid';
        document.getElementById('local-video').srcObject = stream;
        triggerSystemNotification(`📞 Calling contact...`);
    }).catch(err => alert("Device Permission Error: " + err.message));
};
window.terminateMediaCall = function() {
    if(hardwareStream) hardwareStream.getTracks().forEach(t => t.stop());
    document.getElementById('video-grid').style.display = 'none';
};

// Global Unified Search Filter Engine (Supports instant keyword matching)
window.executeGlobalSearch = function() {
    const q = document.getElementById('global-search-input').value.toLowerCase();
    document.querySelectorAll('.post-card').forEach(p => p.style.display = p.innerText.toLowerCase().includes(q) ? 'block' : 'none');
    document.querySelectorAll('.user-card-item').forEach(u => u.style.display = u.innerText.toLowerCase().includes(q) ? 'block' : 'none');
    document.querySelectorAll('.group-card').forEach(g => g.style.display = g.innerText.toLowerCase().includes(q) ? 'block' : 'none');
};

// Directory Synchronization
function syncNetworkDirectory() {
    db.collection('profiles').onSnapshot(snap => {
        const list = document.getElementById('users-directory-list');
        list.innerHTML = "";
        let count = 0;
        snap.forEach(doc => {
            const p = doc.data();
            if(p.uid !== auth.currentUser.uid) {
                count++;
                const isFollowing = currentProfile.following && currentProfile.following.includes(p.uid);
                list.innerHTML += `
                    <div class="user-card-item">
                        <img src="${p.avatar}" class="avatar-sm">
                        <span><strong>${p.username}</strong></span>
                        <button onclick="toggleFollowUser('${p.uid}', ${isFollowing})" style="width:auto; padding:5px; background:${isFollowing?'#ccc':'#d93025'}; color:white;">
                            ${isFollowing ? 'Unfollow' : 'Follow'}
                        </button>
                    </div>`;
            }
        });
        if(count === 0) list.innerHTML = `<p class="empty-state">unavailable</p>`;
    });
}

window.toggleFollowUser = function(targetUid, isFollowing) {
    const ref = db.collection('profiles').doc(auth.currentUser.uid);
    if(isFollowing) {
        ref.update({ following: firebase.firestore.FieldValue.arrayRemove(targetUid) }).then(() => triggerSystemNotification("unbelievable"));
    } else {
        ref.update({ following: firebase.firestore.FieldValue.arrayUnion(targetUid) }).then(() => triggerSystemNotification("🎯 Added to contacts!"));
    }
};

// Stories Engine
window.addNewStory = function() {
    const url = prompt("Paste your photo link:");
    if(url) db.collection('stories').add({ url: url, username: currentProfile.username, timestamp: Date.now() });
};
function listenToStories() {
    db.collection('stories').onSnapshot(snap => {
        const area = document.getElementById('stories-area'); area.innerHTML = "";
        snap.forEach(doc => { if (Date.now() - doc.data().timestamp < 86400000) area.innerHTML += `<div class="story-bubble" style="background-image:url('${doc.data().url}')"><span>${doc.data().username}</span></div>`; });
    });
}

// Groups & Community Management Base
window.createNewCommunityGroup = function() {
    const name = document.getElementById('new-group-name').value;
    if(!name.trim()) return;
    db.collection('groups').add({ name: name, creator: auth.currentUser.uid, members: [auth.currentUser.uid] })
        .then(() => { document.getElementById('new-group-name').value = ""; triggerSystemNotification("Community group created!"); });
};

function syncCommunityGroups() {
    db.collection('groups').onSnapshot(snap => {
        const myArea = document.getElementById('my-groups-list');
        const allArea = document.getElementById('all-groups-directory');
        myArea.innerHTML = ""; allArea.innerHTML = "";
        
        snap.forEach(doc => {
            const g = doc.data();
            const gid = doc.id;
            const isMember = g.members.includes(auth.currentUser.uid);
            
            if(g.creator === auth.currentUser.uid) {
                myArea.innerHTML += `<div class="group-card" style="cursor:pointer;" onclick="launchGroupWallInterface('${gid}', '${g.name}')">👑 <strong>${g.name}</strong> (Click to open Wall)</div>`;
            }
            if(isMember) {
                allArea.innerHTML += `<div class="group-card" style="cursor:pointer; background:#e8f5e9;" onclick="launchGroupWallInterface('${gid}', '${g.name}')">📁 <strong>${g.name}</strong> (Member - Tap Wall)</div>`;
            } else {
                allArea.innerHTML += `
                    <div class="group-card">
                        <span>📁 <strong>${g.name}</strong></span>
                        <button onclick="joinGroupSpace('${gid}')" style="width:auto; padding:4px; background:#4285f4; color:white;">Join</button>
                    </div>`;
            }
        });
    });
}

window.joinGroupSpace = function(gid) {
    db.collection('groups').doc(gid).update({ members: firebase.firestore.FieldValue.arrayUnion(auth.currentUser.uid) })
        .then(() => triggerSystemNotification("Joined community!"));
};

// Open Group Feed Wall Wall
window.launchGroupWallInterface = function(gid, gname) {
    activeGroupId = gid;
    document.getElementById('active-group-title').innerText = `${gname} — Public Wall Feed`;
    document.getElementById('active-group-wall').style.display = 'block';
    
    db.collection('group_posts').where("groupId", "==", gid).orderBy("timestamp", "desc").onSnapshot(snap => {
        const gFeed = document.getElementById('group-posts-feed');
        gFeed.innerHTML = "";
        snap.forEach(doc => { renderSinglePostCard(gFeed, doc, "group"); });
    });
};

window.submitPostToActiveGroup = function() {
    const text = document.getElementById('group-post-text').value;
    if(!text.trim() || !activeGroupId) return;
    db.collection('group_posts').add({
        text: text, groupId: activeGroupId, uid: auth.currentUser.uid, author: currentProfile.username, avatar: currentProfile.avatar,
        timestamp: firebase.firestore.FieldValue.serverTimestamp(), likes: [], dislikes: [], sharesCount: 0
    }).then(() => {
        document.getElementById('group-post-text').value = "";
        triggerSystemNotification("Published to Group Wall!");
    });
};
