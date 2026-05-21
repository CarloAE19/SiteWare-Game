// Wait until the HTML is fully loaded before running the script
document.addEventListener('DOMContentLoaded', () => {
    
    // Select the form element
    const loginForm = document.querySelector('form');

    // Listen for the form submission
    loginForm.addEventListener('submit', (event) => {
        // Prevent the default page refresh
        event.preventDefault();

        // Grab the text entered into the username and password fields
        const usernameInput = document.getElementById('username').value;
        const passwordInput = document.getElementById('password').value;

        // --- SIMULATED LOGIN CHECK ---
        // For testing, try typing 'admin' for the username and '1234' for the password
        if (usernameInput === 'admin' && passwordInput === '1234') {
            
            // Success alert tailored to your project
            alert(`Login Successful!\n\nWelcome back, ${usernameInput}.\nConnecting to GB Construction Enterprise inventory...`);
            
            // Redirect to the game interface
            window.location.href = "game.html";
            
        } else {
            // Failure alert
            alert('Access Denied: Invalid username or password.');
            
            // Clear the password field so they can try again quickly
            document.getElementById('password').value = '';
        }
    });

    // --- EXTRA LINK FUNCTIONALITY ---
    // Make the side links interactive for demonstration purposes
    const forgotPasswordLink = document.querySelector('.forgot-password .link-item');
    const registerLink = document.querySelector('.register-link .link-item');

    forgotPasswordLink.addEventListener('click', (e) => {
        e.preventDefault(); // Stop the link from jumping to the top of the page
        alert('Password recovery module is currently offline.');
    });

    registerLink.addEventListener('click', (e) => {
        e.preventDefault();
        alert('Notice: Registration is restricted to authorized personnel only. Please contact the warehouse manager.');
    });
});